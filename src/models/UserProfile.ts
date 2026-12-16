export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  /** Whether scheduled month-end local notifications are enabled. Defaults to true when omitted. */
  monthEndNotificationsEnabled?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateUserProfileInput {
  uid: string;
  name: string;
  email: string;
  monthEndNotificationsEnabled?: boolean;
}

export interface UpdateUserProfileInput {
  name?: string;
  email?: string;
  monthEndNotificationsEnabled?: boolean;
}
