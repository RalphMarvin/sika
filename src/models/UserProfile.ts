export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateUserProfileInput {
  uid: string;
  name: string;
  email: string;
}

export interface UpdateUserProfileInput {
  name?: string;
  email?: string;
}
