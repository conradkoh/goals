import { api } from '@workspace/backend/convex/_generated/api';
import { ConvexHttpClient } from 'convex/browser';
import type { SessionId } from 'convex-helpers/server/sessions';

import { getConvexUrl } from './env';

interface SeedWeeklyGoalParams {
  sessionId: SessionId;
  year: number;
  quarter: number;
  weekNumber: number;
  quarterlyTitle: string;
  weeklyTitle: string;
}

/**
 * Seeds a starred quarterly goal and one weekly goal child for a specific week.
 * Uses the normal user mutations with the test session, so the seeded goal
 * appears only when the dashboard queries the matching year, quarter, and week.
 */
export async function seedWeeklyGoal({
  sessionId,
  year,
  quarter,
  weekNumber,
  quarterlyTitle,
  weeklyTitle,
}: SeedWeeklyGoalParams): Promise<void> {
  const client = new ConvexHttpClient(getConvexUrl());
  const quarterlyGoalId = await client.mutation(api.dashboard.createQuarterlyGoal, {
    sessionId,
    year,
    quarter,
    title: quarterlyTitle,
    weekNumber,
    isStarred: true,
  });
  await client.mutation(api.dashboard.createWeeklyGoal, {
    sessionId,
    title: weeklyTitle,
    parentId: quarterlyGoalId,
    weekNumber,
  });
}
