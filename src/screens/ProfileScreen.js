import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  StatusBar,
  Alert,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { TextInput, Button, Chip, Divider } from 'react-native-paper';
import { COLORS, TYPOGRAPHY, SPACING, BORDER_RADIUS, SHADOWS } from '../constants/theme';
import { supabase } from '../lib/supabase';
import { updateProfile } from '../lib/api';

const ALL_SKILLS = [
  'React Native', 'JavaScript', 'Python', 'Java', 'C++',
  'Node.js', 'UI/UX', 'Machine Learning', 'Flutter', 'Firebase',
  'AWS', 'Docker', 'Git', 'MongoDB', 'SQL',
];

export default function ProfileScreen() {
  const navigation = useNavigation();
  const [name, setName] = useState('');
  const [year, setYear] = useState('');
  const [selectedSkills, setSelectedSkills] = useState([]);
  const [available, setAvailable] = useState(true);

  const toggleSkill = (skill) => {
    setSelectedSkills((prev) =>
      prev.includes(skill)
        ? prev.filter((s) => s !== skill)
        : [...prev, skill]
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.headerBar}>
        <Text style={styles.headerTitle}>My Profile</Text>
        <Text style={styles.headerSubtitle}>Manage your info & skills</Text>
      </View>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        {/* Basic Info */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Basic Information</Text>
          <TextInput
            label="Full Name"
            value={name}
            onChangeText={setName}
            mode="outlined"
            outlineColor={COLORS.border}
            activeOutlineColor={COLORS.accent}
            outlineStyle={{ borderRadius: BORDER_RADIUS.md }}
            left={<TextInput.Icon icon="account-outline" />}
            style={styles.input}
          />
          <TextInput
            label="Year of Study"
            value={year}
            onChangeText={setYear}
            mode="outlined"
            outlineColor={COLORS.border}
            activeOutlineColor={COLORS.accent}
            outlineStyle={{ borderRadius: BORDER_RADIUS.md }}
            left={<TextInput.Icon icon="school-outline" />}
            keyboardType="number-pad"
            placeholder="e.g. 2"
            style={styles.input}
          />
        </View>

        <Divider style={styles.divider} />

        {/* Skills */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Skills</Text>
          <Text style={styles.sectionHint}>
            Tap to select your skills ({selectedSkills.length} selected)
          </Text>
          <View style={styles.chipGrid}>
            {ALL_SKILLS.map((skill) => {
              const isSelected = selectedSkills.includes(skill);
              return (
                <Chip
                  key={skill}
                  selected={isSelected}
                  onPress={() => toggleSkill(skill)}
                  style={[
                    styles.skillChip,
                    isSelected && styles.skillChipSelected,
                  ]}
                  textStyle={[
                    styles.skillChipText,
                    isSelected && styles.skillChipTextSelected,
                  ]}
                  showSelectedOverlay={false}
                >
                  {skill}
                </Chip>
              );
            })}
          </View>
        </View>

        <Divider style={styles.divider} />

        {/* Availability */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Availability</Text>
          <View style={styles.availRow}>
            <Chip
              selected={available}
              onPress={() => setAvailable(true)}
              style={[styles.availChip, available && styles.availActive]}
              textStyle={[styles.availText, available && styles.availActiveText]}
              showSelectedOverlay={false}
            >
              ✅ Available
            </Chip>
            <Chip
              selected={!available}
              onPress={() => setAvailable(false)}
              style={[styles.availChip, !available && styles.unavailActive]}
              textStyle={[styles.availText, !available && styles.availActiveText]}
              showSelectedOverlay={false}
            >
              🚫 Busy
            </Chip>
          </View>
        </View>

        {/* Save */}
        <Button
          mode="contained"
          buttonColor={COLORS.accent}
          textColor={COLORS.white}
          style={styles.saveButton}
          contentStyle={styles.saveContent}
          labelStyle={TYPOGRAPHY.button}
          onPress={async () => {
            try {
              const { data: { user }, error: userError } = await supabase.auth.getUser();
              const { data: { session } } = await supabase.auth.getSession();

              if (userError || !user) {
                console.error('Auth Error: Could not get your user ID', userError);
                Alert.alert('Session Expired', 'Please log in again.');
                await supabase.auth.signOut();
                return;
              }

              const profilePayload = {
                id: user.id,
                full_name: name,
                year_of_study: year,
                skills: selectedSkills,
                available: available,
                updated_at: new Date().toISOString(),
              };

              try {
                // Primary: route through FastAPI backend for validation
                await updateProfile(profilePayload, session?.access_token);
              } catch (backendErr) {
                console.warn('[Profile] FastAPI unavailable, falling back to Supabase upsert:', backendErr.message);
                // Fallback: write directly to Supabase
                const { error: dbError } = await supabase.from('profiles').upsert(profilePayload);
                if (dbError) throw dbError;
              }

              Alert.alert('Success', 'Profile saved successfully!');
            } catch (error) {
              console.error('Error saving profile:', error);
              Alert.alert('Error', 'Could not save profile. Please try again.');
            }
          }}
        >
          Save Profile
        </Button>

        <Divider style={styles.divider} />

        {/* Sign Out */}
        <Button
          mode="outlined"
          textColor={COLORS.error}
          style={styles.signOutButton}
          contentStyle={styles.saveContent}
          labelStyle={TYPOGRAPHY.button}
          icon="logout"
          onPress={() => {
            Alert.alert(
              'Sign Out',
              'Are you sure you want to sign out?',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Sign Out',
                  style: 'destructive',
                  onPress: async () => {
                    await supabase.auth.signOut();
                    // RootNavigator listens to onAuthStateChange and will
                    // automatically swap to AuthStack — no manual navigation needed.
                  },
                },
              ]
            );
          }}
        >
          Sign Out
        </Button>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  headerBar: {
    backgroundColor: COLORS.surface,
    paddingTop: 52,
    paddingBottom: SPACING.md,
    paddingHorizontal: SPACING.lg,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerTitle: { ...TYPOGRAPHY.h2, color: COLORS.primary },
  headerSubtitle: { ...TYPOGRAPHY.bodySmall, color: COLORS.textSecondary, marginTop: 2 },
  scroll: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  section: { marginBottom: SPACING.md },
  sectionTitle: {
    ...TYPOGRAPHY.subtitle,
    color: COLORS.text,
    marginBottom: SPACING.sm,
  },
  sectionHint: {
    ...TYPOGRAPHY.bodySmall,
    color: COLORS.textSecondary,
    marginBottom: SPACING.sm,
  },
  input: {
    backgroundColor: COLORS.surface,
    marginBottom: SPACING.sm,
  },
  divider: { marginVertical: SPACING.md, backgroundColor: COLORS.border },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  skillChip: {
    backgroundColor: COLORS.surfaceVariant,
    borderRadius: BORDER_RADIUS.full,
  },
  skillChipSelected: {
    backgroundColor: COLORS.accent,
  },
  skillChipText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.text,
  },
  skillChipTextSelected: {
    color: COLORS.white,
  },
  availRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  availChip: {
    backgroundColor: COLORS.surfaceVariant,
    borderRadius: BORDER_RADIUS.full,
  },
  availActive: { backgroundColor: COLORS.success },
  unavailActive: { backgroundColor: COLORS.error },
  availText: { ...TYPOGRAPHY.caption, color: COLORS.text },
  availActiveText: { color: COLORS.white },
  saveButton: {
    borderRadius: BORDER_RADIUS.md,
    marginTop: SPACING.lg,
  },
  saveContent: { height: 50 },
  signOutButton: {
    borderRadius: BORDER_RADIUS.md,
    borderColor: COLORS.error,
    marginBottom: SPACING.lg,
  },
});
