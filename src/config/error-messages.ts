const ERROR_MESSAGES: Record<string, string> = {
  // Auth
  AUTH_BAD_REQUEST: 'Something was wrong with your request. Please check and try again.',
  AUTH_UNAUTHORIZED: 'Invalid email or password. Please try again.',
  AUTH_INVALID_TOKEN: 'Your session has expired. Please sign in again.',
  AUTH_INVALID_REFRESH: 'Your session has expired. Please sign in again.',
  AUTH_REFRESH_REUSE_DETECTED: 'For your security, this session has been terminated. Please sign in again.',
  AUTH_FORBIDDEN: "You don't have permission to do that.",
  // Login and one-time codes are rate limited. The only remedy is to wait.
  RATE_LIMITED: 'Too many attempts. Please wait a few minutes and try again.',
  // Running code is its own permission, separate from being signed in.
  COMPILER_FORBIDDEN:
    "Your account doesn't have permission to run code. Please contact your administrator.",
  INTERNAL_ERROR: 'Something went wrong on our end. Please try again in a moment.',
  AI_SERVICE_ERROR: 'The AI service is temporarily unavailable. Please try again in a moment.',
  // Compiler host problems, not candidate mistakes — worded so nobody reads
  // them as an error in their own code.
  COMPILER_UNAVAILABLE:
    'The code runner is temporarily unavailable. Your code has not been lost — please try again in a moment.',
  COMPILER_UNSUPPORTED_LANGUAGE:
    'That language is not supported by the code runner. Please pick another one.',
  // Domain
  USER_NOT_FOUND: "We couldn't find an account with that email address.",
  // Deliberately does not name a field: the backend raises this code for a
  // duplicate email AND a duplicate mobile number, and naming the wrong one
  // sends people off to check details that are fine. Registration reads the
  // server's message to mark the offending field — see RegisterPage.
  USER_ALREADY_EXISTS:
    'An account with these details already exists. Try signing in instead.',
  USER_INACTIVE: 'This account has been deactivated. Please contact support.',
  PASSWORD_POLICY: 'Password must be between 8 and 64 characters.',
  PASSWORD_MISMATCH: "The passwords you entered don't match.",
  STORAGE_ERROR: 'There was a problem saving your file. Please try again.',
  INVALID_OTP: 'That code is invalid or has expired. Please request a new one.',
  // Resources
  RESOURCE_NOT_FOUND: "The requested item couldn't be found. It may have been removed.",
  JOB_NOT_FOUND: "That job posting couldn't be found. It may have been removed.",
  ASSESSMENT_NOT_FOUND: 'Assessment not found. Please check and try again.',
  ASSESSMENT_EXPIRED: 'This assessment has expired and is no longer available.',
  APPLICATION_DEADLINE_PASSED: 'The application deadline for this job has passed.',
  INTERVIEW_NOT_FOUND: 'Interview not found. Please check and try again.',
  // Files
  FILE_TOO_LARGE: 'That file is too large. Please choose a smaller file.',
  INVALID_FILE_TYPE: "That file type isn't supported. Please choose a different file.",
  // Learning, Grow & Career (Phase 3)
  LEARNING_ACCESS_DENIED: 'This plan is not enabled for you. Ask the iSignTech team to enable it.',
  RESULT_NOT_RELEASED: 'This result has not been released to you yet. It will appear once the iSignTech team shares it.',
  LEARNING_DAILY_LIMIT:
    'You have used today\'s AI chat messages. The allowance resets within 24 hours.',
  LEARNING_PLAN_NOT_FOUND:
    'No personalized learning plan was found for this job yet. Complete an assessment or generate a plan from your results.',
  LEARNING_TOPIC_NOT_FOUND:
    'The selected learning topic could not be found. Please refresh your roadmap.',
  LEARNING_AI_UNAVAILABLE:
    'The AI Learning Tutor is temporarily unavailable. Your notes and progress are safe — please try again shortly.',
  LEARNING_QUOTA_EXCEEDED:
    'You have reached your current learning plan usage limit. Please try again later or contact your administrator.',
  LEARNING_NOTE_SAVE_FAILED:
    'Could not save your study note right now. Please try again.',
  LEARNING_GROW_UNAVAILABLE:
    'The AI Professor session is temporarily unavailable. Please try again in a moment.',
  LEARNING_REASSESSMENT_FAILED:
    'Could not evaluate your practice reassessment right now. Please try again.',
  // Network
  NETWORK_ERROR: 'Unable to connect. Please check your internet connection and try again.',
  TIMEOUT_ERROR: 'The request took too long. Please try again.',
};

export function getErrorMessage(code?: string, fallback?: string): string {
  if (code && ERROR_MESSAGES[code]) {
    return ERROR_MESSAGES[code];
  }
  return fallback || 'Something went wrong. Please try again.';
}
