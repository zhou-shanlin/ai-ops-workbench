import { create } from "zustand";

export type UserRole = "ADMIN" | "OPERATOR" | "VIEWER";
export type NavTab = "copilot" | "orders" | "approvals";

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

interface AppState {
  user: CurrentUser | null;
  role: UserRole;
  activeTab: NavTab;
  setUser: (user: CurrentUser | null) => void;
  setRole: (role: UserRole) => void;
  setActiveTab: (tab: NavTab) => void;
}

export const useAppStore = create<AppState>((set) => ({
  user: null,
  role: "VIEWER",
  activeTab: "copilot",
  setUser: (user) => set({ user, role: user?.role ?? "VIEWER" }),
  setRole: (role) => set({ role }),
  setActiveTab: (activeTab) => set({ activeTab }),
}));
