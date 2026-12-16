export interface AuthContext {
  sessionId: string;
  userId: string;
  username: string;
  csrfToken: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthContext;
  }
}
