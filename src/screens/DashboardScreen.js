import React, { useRef, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  StatusBar,
  ScrollView,
  FlatList,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Chip } from 'react-native-paper';
import { useFocusEffect } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { supabase } from '../lib/supabase';
import { API_URL, fetchIncomingRequests, updateApplicationStatus } from '../lib/api';
import { COLORS, TYPOGRAPHY, SPACING, BORDER_RADIUS, SHADOWS } from '../constants/theme';

// ─── Incoming Request Card ──────────────────────────────────────────────────
function IncomingRequestCard({ item, onDecision, deciding }) {
  const applicant = item.profiles || {};
  const applicantName = applicant.full_name || 'Unknown Applicant';
  const applicantSkills = applicant.skills || [];
  const projectTitle = item.opportunities?.title || 'Unknown Project';
  const dateStr = item.created_at
    ? new Date(item.created_at).toLocaleDateString('en-IN', {
        month: 'short', day: 'numeric', year: 'numeric',
      })
    : '';

  return (
    <View style={styles.reqCard}>
      <View style={styles.reqHeader}>
        <Text style={styles.reqProject} numberOfLines={1}>{projectTitle}</Text>
        <Text style={styles.reqDate}>{dateStr}</Text>
      </View>

      <View style={styles.reqApplicantRow}>
        <View style={styles.reqAvatar}>
          <Text style={styles.reqAvatarText}>
            {applicantName.charAt(0).toUpperCase()}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.reqName}>{applicantName}</Text>
          {applicantSkills.length > 0 && (
            <View style={styles.reqChipRow}>
              {applicantSkills.slice(0, 4).map((skill) => (
                <Chip
                  key={skill}
                  style={styles.reqChip}
                  textStyle={styles.reqChipText}
                  compact
                >
                  {skill}
                </Chip>
              ))}
              {applicantSkills.length > 4 && (
                <Text style={styles.reqMoreSkills}>
                  +{applicantSkills.length - 4} more
                </Text>
              )}
            </View>
          )}
        </View>
      </View>

      {item.message ? (
        <Text style={styles.reqMessage} numberOfLines={2}>
          "{item.message}"
        </Text>
      ) : null}

      <View style={styles.reqActions}>
        <TouchableOpacity
          style={[styles.decisionBtn, styles.acceptBtn]}
          activeOpacity={0.8}
          disabled={!!deciding}
          onPress={() => onDecision(item.id, 'accepted')}
        >
          <Text style={styles.acceptBtnText}>
            {deciding ? '⏳' : '✅  Accept'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.decisionBtn, styles.rejectBtn]}
          activeOpacity={0.8}
          disabled={!!deciding}
          onPress={() => onDecision(item.id, 'rejected')}
        >
          <Text style={styles.rejectBtnText}>
            {deciding ? '⏳' : '❌  Reject'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ─── Status badge helper ────────────────────────────────────────────────────
function getStatusStyle(status) {
  switch (status) {
    case 'accepted':
      return { badge: styles.statusAccepted, text: styles.statusTextAccepted };
    case 'rejected':
      return { badge: styles.statusRejected, text: styles.statusTextRejected };
    default:
      return { badge: styles.statusPending, text: styles.statusTextPending };
  }
}

export default function DashboardScreen({ navigation }) {
  const scaleFind = useRef(new Animated.Value(1)).current;
  const scalePost = useRef(new Animated.Value(1)).current;
  const [applications, setApplications] = useState([]);
  const [loadingApps, setLoadingApps] = useState(true);
  const [appsError, setAppsError] = useState(null);

  const [incomingRequests, setIncomingRequests] = useState([]);
  const [loadingIncoming, setLoadingIncoming] = useState(true);
  const [incomingError, setIncomingError] = useState(null);
  const [decidingId, setDecidingId] = useState(null);

  // ─── Fetch My Active Applications ───────────────────────────────────────
  const fetchApplications = async () => {
    setAppsError(null);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    try {
      setLoadingApps(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        clearTimeout(timeoutId);
        setLoadingApps(false);
        return;
      }

      const res = await fetch(`${API_URL}/my-applications/${user.id}`, {
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        const data = await res.json();
        setApplications(data || []);
      } else {
        setAppsError(`Server error ${res.status}`);
      }
    } catch (err) {
      clearTimeout(timeoutId);
      const isTimeout = err.name === 'AbortError';
      setAppsError(
        isTimeout
          ? 'Backend timed out after 10 s. Is FastAPI running?'
          : err.message || 'Failed to load applications.'
      );
    } finally {
      setLoadingApps(false);
    }
  };

  // ─── Fetch Incoming Requests (for projects I own) ───────────────────────
  const fetchIncoming = async () => {
    setIncomingError(null);
    try {
      setLoadingIncoming(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setLoadingIncoming(false);
        return;
      }
      const data = await fetchIncomingRequests(user.id);
      setIncomingRequests(data || []);
    } catch (err) {
      setIncomingError(err.message || 'Failed to load incoming requests.');
    } finally {
      setLoadingIncoming(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchApplications();
      fetchIncoming();
    }, [])
  );

  const animatePress = (scale) => {
    Animated.sequence([
      Animated.spring(scale, { toValue: 0.95, useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, friction: 3, useNativeDriver: true }),
    ]).start();
  };

  // ─── Accept / Reject handler ────────────────────────────────────────────
  const handleDecision = async (applicationId, status) => {
    setDecidingId(applicationId);
    try {
      await updateApplicationStatus(applicationId, status);
      // Remove the card from the list
      setIncomingRequests((prev) => prev.filter((r) => r.id !== applicationId));
      // Refresh the student's applications list too (reflects new status)
      fetchApplications();
      Alert.alert(
        'Success ✅',
        `Application has been ${status}.`
      );
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to update status.');
    } finally {
      setDecidingId(null);
    }
  };

  // ─── Render: My Active Applications item ────────────────────────────────
  const renderAppItem = ({ item }) => {
    const title = item.opportunities?.title || 'Unknown Project';
    const statusStyle = getStatusStyle(item.status);

    return (
      <View style={styles.appCard}>
        <View style={styles.appInfo}>
          <Text style={styles.appTitle}>{title}</Text>
          <Text style={styles.appDate}>
            {new Date(item.created_at).toLocaleDateString()}
          </Text>
        </View>
        <View style={[styles.statusBadge, statusStyle.badge]}>
          <Text style={[styles.statusText, statusStyle.text]}>
            {item.status.charAt(0).toUpperCase() + item.status.slice(1)}
          </Text>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />

      <LinearGradient
        colors={[COLORS.primary, COLORS.primaryLight]}
        style={styles.header}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      >
        <Text style={styles.greeting}>Welcome, Savanite! 👋</Text>
        <Text style={styles.subtitle}>What would you like to do today?</Text>
        <View style={styles.headerCurve} />
      </LinearGradient>

      <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} showsVerticalScrollIndicator={false}>
        {/* Find Opportunities */}
        <Animated.View style={{ transform: [{ scale: scaleFind }] }}>
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => {
              animatePress(scaleFind);
              navigation.navigate('Feed');
            }}
            style={styles.bigCard}
          >
            <LinearGradient
              colors={[COLORS.accent, '#009B8D']}
              style={styles.bigCardGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
            >
              <Text style={styles.bigCardIcon}>🔍</Text>
              <Text style={styles.bigCardTitle}>Find Opportunities</Text>
              <Text style={styles.bigCardDesc}>
                Discover events, projects & teams looking for your skills
              </Text>
            </LinearGradient>
          </TouchableOpacity>
        </Animated.View>

        {/* Post Opportunity */}
        <Animated.View style={{ transform: [{ scale: scalePost }] }}>
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => {
              animatePress(scalePost);
              navigation.getParent()?.navigate('PostOpportunity');
            }}
            style={styles.bigCard}
          >
            <LinearGradient
              colors={[COLORS.primary, COLORS.primaryLight]}
              style={styles.bigCardGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
            >
              <Text style={styles.bigCardIcon}>📢</Text>
              <Text style={styles.bigCardTitle}>Post Opportunity</Text>
              <Text style={styles.bigCardDesc}>
                Create an event or project and find the right teammates
              </Text>
            </LinearGradient>
          </TouchableOpacity>
        </Animated.View>

        {/* ─── Incoming Requests Section ─────────────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Incoming Requests</Text>
          {incomingRequests.length > 0 && (
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{incomingRequests.length}</Text>
            </View>
          )}
        </View>

        {loadingIncoming ? (
          <ActivityIndicator color={COLORS.primary} style={{ marginTop: SPACING.md }} />
        ) : incomingError ? (
          <View style={styles.emptyWrap}>
            <Text style={[styles.emptyText, { color: '#B71C1C', marginBottom: 12 }]}>
              ⚠️ {incomingError}
            </Text>
            <TouchableOpacity onPress={fetchIncoming} style={styles.retryBtn}>
              <Text style={styles.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : incomingRequests.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyIcon}>📬</Text>
            <Text style={styles.emptyText}>No pending requests for your projects.</Text>
          </View>
        ) : (
          <FlatList
            data={incomingRequests}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <IncomingRequestCard
                item={item}
                onDecision={handleDecision}
                deciding={decidingId === item.id ? 'loading' : null}
              />
            )}
            scrollEnabled={false}
            contentContainerStyle={styles.reqList}
          />
        )}

        {/* ─── My Active Applications Section ───────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>My Active Applications</Text>
        </View>

        {loadingApps ? (
          <ActivityIndicator color={COLORS.primary} style={{ marginTop: SPACING.md }} />
        ) : appsError ? (
          <View style={styles.emptyWrap}>
            <Text style={[styles.emptyText, { color: '#B71C1C', marginBottom: 12 }]}>
              ⚠️ {appsError}
            </Text>
            <TouchableOpacity
              onPress={fetchApplications}
              style={styles.retryBtn}
            >
              <Text style={styles.retryBtnText}>Retry Connection</Text>
            </TouchableOpacity>
          </View>
        ) : applications.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyText}>You haven't applied to any projects yet.</Text>
          </View>
        ) : (
          <FlatList
            data={applications}
            keyExtractor={item => item.id}
            renderItem={renderAppItem}
            scrollEnabled={false}
            contentContainerStyle={styles.appList}
          />
        )}
        <View style={{ height: SPACING.xxl }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  header: {
    paddingTop: 56,
    paddingBottom: 40,
    paddingHorizontal: SPACING.lg,
  },
  greeting: {
    ...TYPOGRAPHY.h1,
    color: COLORS.white,
    marginBottom: SPACING.xs,
  },
  subtitle: {
    ...TYPOGRAPHY.body,
    color: 'rgba(255,255,255,0.8)',
  },
  headerCurve: {
    position: 'absolute',
    bottom: -1,
    left: 0,
    right: 0,
    height: 32,
    backgroundColor: COLORS.background,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  body: {
        flex: 1,
  },
  bodyContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    gap: SPACING.lg,
  },
  bigCard: {
    borderRadius: BORDER_RADIUS.lg,
    overflow: 'hidden',
    ...SHADOWS.lg,
  },
  bigCardGradient: {
    padding: SPACING.xl,
    minHeight: 170,
    justifyContent: 'center',
  },
  bigCardIcon: {
    fontSize: 40,
    marginBottom: SPACING.sm,
  },
  bigCardTitle: {
    ...TYPOGRAPHY.h2,
    color: COLORS.white,
    marginBottom: SPACING.xs,
  },
  bigCardDesc: {
    ...TYPOGRAPHY.body,
    color: 'rgba(255,255,255,0.85)',
  },
  sectionHeader: {
    marginTop: SPACING.md,
    marginBottom: SPACING.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  sectionTitle: {
    ...TYPOGRAPHY.h3,
    color: COLORS.text,
  },
  countBadge: {
    backgroundColor: COLORS.error,
    borderRadius: BORDER_RADIUS.full,
    minWidth: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  countBadgeText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 12,
  },
  emptyWrap: {
    padding: SPACING.lg,
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.md,
    alignItems: 'center',
  },
  emptyIcon: { fontSize: 36, marginBottom: SPACING.sm },
  emptyText: {
    ...TYPOGRAPHY.bodySmall,
    color: COLORS.textSecondary,
  },

  // ─── Incoming Request Card ──────────────────────────────────────────────
  reqList: { gap: SPACING.sm },
  reqCard: {
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.md,
    padding: SPACING.md,
    ...SHADOWS.sm,
  },
  reqHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  reqProject: {
    ...TYPOGRAPHY.subtitle,
    color: COLORS.primary,
    flex: 1,
    marginRight: SPACING.sm,
  },
  reqDate: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textLight,
  },
  reqApplicantRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  reqAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reqAvatarText: {
    ...TYPOGRAPHY.subtitle,
    color: COLORS.white,
    fontSize: 18,
  },
  reqName: {
    ...TYPOGRAPHY.subtitle,
    color: COLORS.text,
    marginBottom: 4,
  },
  reqChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    alignItems: 'center',
  },
  reqChip: {
    backgroundColor: COLORS.surfaceVariant,
    borderRadius: BORDER_RADIUS.full,
    height: 26,
  },
  reqChipText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.primary,
    fontSize: 11,
  },
  reqMoreSkills: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textLight,
    marginLeft: 2,
  },
  reqMessage: {
    ...TYPOGRAPHY.bodySmall,
    color: COLORS.textSecondary,
    fontStyle: 'italic',
    marginBottom: SPACING.sm,
    paddingLeft: SPACING.xs,
    borderLeftWidth: 2,
    borderLeftColor: COLORS.border,
  },
  reqActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  decisionBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: BORDER_RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptBtn: {
    backgroundColor: '#E8F5E9',
  },
  rejectBtn: {
    backgroundColor: '#FFEBEE',
  },
  acceptBtnText: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: '#2E7D32',
    fontSize: 14,
  },
  rejectBtnText: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: '#C62828',
    fontSize: 14,
  },

  // ─── My Applications ───────────────────────────────────────────────────
  appList: {
    gap: SPACING.sm,
  },
  appCard: {
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    borderRadius: BORDER_RADIUS.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...SHADOWS.sm,
  },
  appInfo: {
    flex: 1,
    marginRight: SPACING.sm,
  },
  appTitle: {
    ...TYPOGRAPHY.subtitle,
    color: COLORS.text,
    marginBottom: 2,
  },
  appDate: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textLight,
  },
  statusBadge: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: BORDER_RADIUS.full,
  },
  statusPending: {
    backgroundColor: '#FFF8E1',
  },
  statusAccepted: {
    backgroundColor: '#E8F5E9',
  },
  statusRejected: {
    backgroundColor: '#FFEBEE',
  },
  statusText: {
    ...TYPOGRAPHY.caption,
    fontWeight: 'bold',
  },
  statusTextPending: {
    color: '#F57F17',
  },
  statusTextAccepted: {
    color: '#2E7D32',
  },
  statusTextRejected: {
    color: '#C62828',
  },
  retryBtn: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: BORDER_RADIUS.md,
  },
  retryBtnText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.white,
    fontWeight: '700',
  },
});
