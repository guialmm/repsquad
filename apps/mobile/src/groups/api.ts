import { requestEmpty, requestJson as request } from "@/api/client";
import type { components } from "@/api/schema";

type Schemas = components["schemas"];
export type GroupSummary = Schemas["GroupSummary"];
export type Group = Schemas["GroupOut"];
export type GroupWeek = Schemas["WeekOut"];

function post(body: object): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

export function listGroups(token: string, signal: AbortSignal) {
  return request<GroupSummary[]>("/groups", token, signal);
}

export function createGroup(
  data: { name: string; weekly_goal: number }, token: string, signal: AbortSignal,
) {
  return request<Group>("/groups", token, signal, post(data));
}

export function joinGroup(inviteCode: string, token: string, signal: AbortSignal) {
  return request<Group>("/groups/join", token, signal, post({ invite_code: inviteCode }));
}

export function getGroup(id: number, token: string, signal: AbortSignal) {
  return request<Group>(`/groups/${id}`, token, signal);
}

export function getGroupWeek(id: number, token: string, signal: AbortSignal) {
  return request<GroupWeek>(`/groups/${id}/week`, token, signal);
}

export function leaveGroup(id: number, token: string, signal: AbortSignal) {
  return requestEmpty(`/groups/${id}/members/me`, token, signal, { method: "DELETE" });
}

export type GroupRanking = Schemas["RankingOut"];

export function getGroupRanking(id: number, exerciseId: number, token: string, signal: AbortSignal) {
  return request<GroupRanking>(`/groups/${id}/ranking?exercise_id=${exerciseId}`, token, signal);
}
