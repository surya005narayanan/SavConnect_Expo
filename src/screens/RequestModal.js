import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  StatusBar,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { TextInput, Button } from 'react-native-paper';
import { Alert } from 'react-native';
import { sendJoinRequest } from '../lib/emailjs';
import { COLORS, TYPOGRAPHY, SPACING, BORDER_RADIUS, SHADOWS } from '../constants/theme';

import { API_URL } from '../lib/api';

export default function RequestModal({ route, navigation }) {
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const opportunity = route?.params?.opportunity;
  const currentUser = route?.params?.currentUser;
  const opportunityTitle = opportunity?.title ?? 'this opportunity';

  // FastAPI 422 returns detail as an array [{loc, msg, type}], not a plain string.
  const parseError = (detail) => {
    if (!detail) return 'Failed to send request.';
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail)) {
      return detail.map(e => `${e.loc?.slice(-1)[0] ?? 'field'}: ${e.msg}`).join('\n');
    }
    return JSON.stringify(detail);
  };

  const handleSend = async () => {
    if (message.trim().length < 10) return;
    setLoading(true);

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const res = await fetch(`${API_URL}/request-to-join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          opportunity_id: opportunity.id,
          applicant_id: currentUser.id,
          message: message.trim(),
        }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      const data = await res.json();
      if (!res.ok) {
        throw new Error(parseError(data.detail));
      }

      const posterName = opportunity?.profiles?.full_name || 'the organiser';
      Alert.alert('Success 🎉', `Your join request has been sent to ${posterName}.`, [
        { text: 'OK', onPress: () => navigation.goBack() },
      ]);
    } catch (err) {
      const msg = err.name === 'AbortError'
        ? 'Request timed out. Check your connection.'
        : err.message || 'Something went wrong.';
      Alert.alert('Send Failed', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.card}>
            <Text style={styles.title}>Request to Join</Text>
            <Text style={styles.subtitle}>
              You're requesting to join "{opportunityTitle}"
            </Text>

            <TextInput
              label="Your Message"
              value={message}
              onChangeText={setMessage}
              mode="outlined"
              outlineColor={COLORS.border}
              activeOutlineColor={COLORS.accent}
              outlineStyle={{ borderRadius: BORDER_RADIUS.md }}
              multiline
              numberOfLines={5}
              placeholder="Introduce yourself and explain why you'd be a great fit…"
              style={styles.input}
            />
            <Text style={styles.hint}>
              Minimum 10 characters. This will be emailed to the organiser.
            </Text>

            <Button
              mode="contained"
              onPress={handleSend}
              loading={loading}
              disabled={message.trim().length < 10 || loading}
              buttonColor={COLORS.accent}
              textColor={COLORS.white}
              labelStyle={TYPOGRAPHY.button}
              contentStyle={styles.buttonContent}
              style={styles.button}
            >
              {loading ? 'Sending…' : 'Send Request'}
            </Button>

            <Button
              mode="text"
              textColor={COLORS.textSecondary}
              onPress={() => navigation.goBack()}
              style={styles.cancelButton}
            >
              Cancel
            </Button>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  flex: { flex: 1 },
  scroll: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.xxl,
    paddingBottom: SPACING.xxl,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.lg,
    padding: SPACING.lg,
    ...SHADOWS.md,
  },
  title: {
    ...TYPOGRAPHY.h2,
    color: COLORS.primary,
    marginBottom: SPACING.xs,
  },
  subtitle: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    marginBottom: SPACING.lg,
  },
  input: {
    backgroundColor: COLORS.surface,
    marginBottom: SPACING.xs,
    minHeight: 120,
    textAlignVertical: 'top',
  },
  hint: {
    ...TYPOGRAPHY.bodySmall,
    color: COLORS.textLight,
    marginBottom: SPACING.lg,
  },
  button: {
    borderRadius: BORDER_RADIUS.md,
    marginBottom: SPACING.sm,
  },
  buttonContent: { height: 50 },
  cancelButton: { marginTop: SPACING.xs },
});
