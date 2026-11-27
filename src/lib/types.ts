export type Module =
  "overview" | "reports" | "rooms" | "users" | "communications";
export type Profile = {
  id: string;
  name: string | null;
  username: string | null;
  avatar_url: string | null;
  is_banned: boolean;
  is_verified: boolean;
  created_at: string;
};
export type Report = {
  id: string;
  reason: string;
  target_type: "post" | "room" | "user";
  target_id: string;
  status: string;
  created_at: string;
  preview: string;
  media_url: string | null;
  media_type: string | null;
  target_exists: boolean;
  subject_user_id: string | null;
  subject: Pick<
    Profile,
    "id" | "name" | "username" | "avatar_url" | "is_banned" | "is_verified"
  > & { report_count: number };
};
export type Room = {
  id: string;
  name: string;
  created_by: string;
  created_at: string;
};
export type AuditLog = {
  id: string;
  actor_email: string;
  action: string;
  target_type: string;
  target_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
};
export type PageData<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
};
export type Metrics = {
  users: number;
  newToday: number;
  posts: number;
  rooms: number;
  reports: number;
  growth: { day: string; users: number; posts: number }[];
  timezone: string;
  updatedAt: string;
};
