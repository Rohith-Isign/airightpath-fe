export interface ProjectSocialLink {
  label: string;
  url: string;
  description?: string;
}

export interface CustomShowcaseSection {
  title: string;
  items: string[];
}

export interface ShowcaseProfile {
  candidateEmail: string;
  firstName: string;
  lastName: string;
  mobileNumber: string;
  publicSlug: string;
  dateOfBirth: string | null;
  highestEducation: string | null;
  city: string | null;
  headline: string | null;
  technicalSkills: string[];
  strengths: string[];
  projectsAndSocial: ProjectSocialLink[];
  customSections: CustomShowcaseSection[];
  hasVideo: boolean;
  hasPhoto: boolean;
  videoUrl: string | null;
  photoUrl: string | null;
  isPublic: boolean;
  publishedBy: string | null;
  publishedAt: string | null;
  updatedAt: string | null;
}

export interface ShowcaseProfileUpdateRequest {
  firstName?: string;
  lastName?: string;
  mobileNumber?: string;
  dateOfBirth?: string;
  highestEducation?: string;
  city?: string;
  headline?: string;
  technicalSkills: string[];
  strengths: string[];
  projectsAndSocial: ProjectSocialLink[];
  customSections: CustomShowcaseSection[];
  isPublic?: boolean;
}
