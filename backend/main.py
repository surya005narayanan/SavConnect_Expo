import os
import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv
from supabase import create_client, Client

load_dotenv()

app = FastAPI(title="PDD Backend API")

# Update CORS for Expo app
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, replace with your exact frontend origins
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize Supabase
supabase_url: str = os.environ.get("SUPABASE_URL", "")
supabase_key: str = os.environ.get("SUPABASE_KEY", "")
supabase: Client = create_client(supabase_url, supabase_key)

class HealthCheckResponse(BaseModel):
    status: str
    message: str

class JoinRequest(BaseModel):
    opportunity_id: str   # UUID string, not int
    applicant_id: str
    message: str

class StatusUpdate(BaseModel):
    status: str  # 'accepted' or 'rejected'

@app.get("/", response_model=HealthCheckResponse)
def read_root():
    return {"status": "ok", "message": "Welcome to the PDD FastAPI Backend"}

@app.get("/health", response_model=HealthCheckResponse)
def health_check():
    return {"status": "ok", "message": "Backend is healthy"}

@app.post("/request-to-join")
async def request_to_join(req: JoinRequest):
    # Fetch applicant profile (name, skills, and email)
    applicant_res = supabase.table("profiles").select("full_name, skills, personal_email").eq("id", req.applicant_id).single().execute()
    applicant_data = applicant_res.data
    if not applicant_data:
        raise HTTPException(status_code=404, detail="Applicant not found")
        
    applicant_name = applicant_data.get("full_name", "Unknown Applicant")
    applicant_email = applicant_data.get("personal_email", "")
    applicant_skills = applicant_data.get("skills", [])
    if not isinstance(applicant_skills, list):
        applicant_skills = []

    # Fetch opportunity (title + skills_required) and poster profile
    opp_res = supabase.table("opportunities").select("title, skills_required, profiles(full_name, personal_email)").eq("id", req.opportunity_id).single().execute()
    opp_data = opp_res.data
    
    if not opp_data:
        raise HTTPException(status_code=404, detail="Opportunity not found")
        
    project_title = opp_data.get("title", "Untitled Project")
    opp_skills = opp_data.get("skills_required", []) or []
    poster_profile = opp_data.get("profiles", {}) or {}
    owner_name = poster_profile.get("full_name", "Project Owner")
    poster_email = poster_profile.get("personal_email")
    
    if not poster_email:
        raise HTTPException(status_code=400, detail="Poster does not have a contact email")

    # Compute matched skills (intersection of applicant skills and required skills)
    applicant_set = set(s.lower() for s in applicant_skills)
    opp_set = set(s.lower() for s in opp_skills)
    overlap = applicant_set & opp_set
    # Preserve original casing from the opportunity's skills_required list
    matched_skills_list = [s for s in opp_skills if s.lower() in overlap]
    matched_skills = ", ".join(matched_skills_list) if matched_skills_list else "None"

    # Insert into applications table first
    try:
        supabase.table("applications").insert({
            "opportunity_id": req.opportunity_id,  # UUID string
            "applicant_id": req.applicant_id,
            "message": req.message,
            "status": "pending"
        }).execute()
    except Exception as e:
        print(f"Error inserting application: {e}")
        raise HTTPException(status_code=500, detail="Failed to record application")

    # Send via EmailJS using httpx — matches the updated template
    emailjs_url = "https://api.emailjs.com/api/v1.0/email/send"
    payload = {
        "service_id": os.environ.get("EMAILJS_SERVICE_ID"),
        "template_id": os.environ.get("EMAILJS_TEMPLATE_ID"),
        "user_id": os.environ.get("EMAILJS_PUBLIC_KEY"),
        "template_params": {
            "to_email": poster_email,
            "owner_name": owner_name,
            "applicant_name": applicant_name,
            "project_title": project_title,
            "matched_skills": matched_skills,
            "applicant_email": applicant_email,
        }
    }
    
    async with httpx.AsyncClient() as client:
        resp = await client.post(emailjs_url, json=payload)
        
    if resp.status_code != 200:
        raise HTTPException(status_code=500, detail=f"EmailJS error: {resp.text}")
        
    return {"status": "success", "message": "Join request sent successfully"}

@app.get("/my-applications/{user_id}")
async def get_my_applications(user_id: str):
    try:
        res = supabase.table("applications").select("*, opportunities(title)").eq("applicant_id", user_id).order("created_at", desc=True).execute()
        return res.data or []
    except Exception as e:
        print(f"Error fetching applications: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch applications")


# ─── Decision: Accept / Reject ───────────────────────────────────────────────
@app.patch("/applications/{application_id}/status")
async def update_application_status(application_id: str, body: StatusUpdate):
    """
    Update the status of an application to 'accepted' or 'rejected'.
    Only the status column is modified — id and created_at are never touched.
    """
    if body.status not in ("accepted", "rejected"):
        raise HTTPException(
            status_code=422,
            detail="Status must be 'accepted' or 'rejected'."
        )

    try:
        # Only update the status column
        res = (
            supabase.table("applications")
            .update({"status": body.status})
            .eq("id", application_id)
            .execute()
        )
        if not res.data:
            raise HTTPException(status_code=404, detail="Application not found.")
        return {"status": "success", "message": f"Application {body.status} successfully."}
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error updating application status: {e}")
        raise HTTPException(status_code=500, detail="Failed to update application status.")


@app.get("/incoming-requests/{user_id}")
async def get_incoming_requests(user_id: str):
    """
    Fetch all pending applications for opportunities owned by the given user.
    Joins applications with:
      - profiles (on applicant_id = profiles.id) for applicant name & skills
      - opportunities (on opportunity_id = opportunities.id) for project title
    Filters: opportunities.posted_by == user_id AND applications.status == 'pending'
    """
    try:
        # 1. Get all opportunity IDs owned by this user
        opp_res = (
            supabase.table("opportunities")
            .select("id")
            .eq("posted_by", user_id)
            .execute()
        )
        opp_ids = [o["id"] for o in (opp_res.data or [])]

        if not opp_ids:
            return []  # User has no posted opportunities

        # 2. Fetch pending applications for those opportunities,
        #    joining profiles (applicant) and opportunities (title)
        app_res = (
            supabase.table("applications")
            .select("id, message, status, created_at, "
                    "profiles!applicant_id(full_name, skills), "
                    "opportunities!opportunity_id(title)")
            .in_("opportunity_id", opp_ids)
            .eq("status", "pending")
            .order("created_at", desc=True)
            .execute()
        )
        return app_res.data or []

    except Exception as e:
        print(f"Error fetching incoming requests: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch incoming requests.")


# ─── Skill-based Matching Engine ────────────────────────────────────────────
@app.get("/recommendations/{user_id}")
async def get_recommendations(user_id: str):
    """
    Returns all opportunities sorted by skill-match score against the user's profile.
    match_score is a 0-100 integer (Jaccard similarity × 100).
    Opportunities with score >= 75 get the ⭐ Top Match badge in the frontend.
    """
    try:
        # 1. Fetch the requesting user's skills
        user_res = supabase.table("profiles").select("skills").eq("id", user_id).single().execute()
        user_skills: list = user_res.data.get("skills", []) if user_res.data else []
        user_skill_set = set(s.lower() for s in user_skills)

        # 2. Fetch all opportunities with poster profile info
        opp_res = supabase.table("opportunities") \
            .select("*, profiles(full_name, personal_email)") \
            .order("created_at", desc=True) \
            .execute()
        opportunities = opp_res.data or []

        # 3. Score each opportunity by Jaccard similarity
        def score(opp: dict) -> int:
            req = set(s.lower() for s in (opp.get("skills_required") or []))
            if not req:
                return 0
            intersection = len(user_skill_set & req)
            union = len(user_skill_set | req)
            return round((intersection / union) * 100) if union > 0 else 0

        for opp in opportunities:
            opp["match_score"] = score(opp)

        # 4. Sort: highest match first, then by newest
        opportunities.sort(key=lambda o: o["match_score"], reverse=True)

        return opportunities

    except Exception as e:
        print(f"Error generating recommendations: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to generate recommendations: {str(e)}")


# ─── Post Opportunity ────────────────────────────────────────────────────────
class OpportunityCreate(BaseModel):
    title: str
    description: str
    skills_required: list[str]
    location: str
    posted_by: str

@app.post("/opportunities", status_code=201)
async def create_opportunity(opp: OpportunityCreate):
    """
    Creates a new opportunity via the FastAPI backend.
    Validates required fields before writing to Supabase.
    """
    if len(opp.title.strip()) < 3:
        raise HTTPException(status_code=422, detail="Title must be at least 3 characters.")
    if len(opp.description.strip()) < 10:
        raise HTTPException(status_code=422, detail="Description must be at least 10 characters.")
    if not opp.skills_required:
        raise HTTPException(status_code=422, detail="At least one skill is required.")
    if len(opp.location.strip()) < 2:
        raise HTTPException(status_code=422, detail="Location must be at least 2 characters.")

    try:
        res = supabase.table("opportunities").insert({
            "title": opp.title.strip(),
            "description": opp.description.strip(),
            "skills_required": opp.skills_required,
            "location": opp.location.strip(),
            "posted_by": opp.posted_by,
        }).execute()
        return res.data[0] if res.data else {"status": "created"}
    except Exception as e:
        print(f"Error creating opportunity: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to create opportunity: {str(e)}")


# ─── Update Profile ──────────────────────────────────────────────────────────
class ProfileUpdate(BaseModel):
    id: str
    full_name: str = ""
    year_of_study: str = ""
    skills: list[str] = []
    available: bool = True
    updated_at: str = ""

@app.post("/profiles/update")
async def update_profile(profile: ProfileUpdate):
    """
    Upserts a user's profile via the FastAPI backend.
    """
    try:
        payload = {
            "id": profile.id,
            "full_name": profile.full_name,
            "year_of_study": profile.year_of_study,
            "skills": profile.skills,
            "available": profile.available,
        }
        if profile.updated_at:
            payload["updated_at"] = profile.updated_at

        res = supabase.table("profiles").upsert(payload).execute()
        return res.data[0] if res.data else {"status": "updated"}
    except Exception as e:
        print(f"Error updating profile: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to update profile: {str(e)}")

