export type UserRole = 'member' | 'moderator' | 'examiner' | 'admin';
export type UserStatus = 'active' | 'suspended';
export type InstitutionType =
  | 'University'
  | 'Polytechnic'
  | 'College'
  | 'Research Institute'
  | 'Independent';

export type ProfileVisibility = 'public' | 'connections' | 'private';
export type MessagePermission = 'everyone' | 'followers' | 'friends';

export interface UserPrivacySettings {
  profileVisibility: ProfileVisibility;
  showInstitution: boolean;
  showOnlineStatus: boolean;
  allowMessagesFrom: MessagePermission;
}

export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  coverUrl: string;
  bio: string;
  country: string;
  institutionId: string;
  institutionName: string;
  institutionType: InstitutionType;
  faculty: string;
  academicLevel: string;
  professionalRole: string;
  skills: string[];
  careerInterests: string[];
  researchInterests: string[];
  achievements: string[];
  website: string;
  verified: boolean;
  role: UserRole;
  status: UserStatus;
  isOnline: boolean;
  privacy: UserPrivacySettings;
  studyHoursThisWeek: number;
  studyStreakDays: number;
  createdAt: string;
}

export interface Institution {
  id: string;
  name: string;
  shortName: string;
  country: string;
  type: InstitutionType;
  website: string;
  verified: boolean;
  status: 'approved' | 'pending';
  suggestedBy?: string;
}

export interface Course {
  id: string;
  title: string;
  code: string;
  department: string;
  description: string;
  progressPercent: number;
  currentTopic: string;
}

export type StudySourceType = 'topic' | 'case' | 'legislation' | 'chapter' | 'document';

export interface StudySource {
  id: string;
  courseId: string;
  type: StudySourceType;
  title: string;
  citation: string;
  summary: string;
  content: string;
  keywords: string[];
}

export type ExamFormat = 'Essay' | 'Problem question' | 'Mixed';
export type ExamDifficulty = 'Foundational' | 'Moderate' | 'Rigorous';
export type MarkingOption =
  | 'Fire Counsel marking guide'
  | 'Upload my marking scheme'
  | 'Combined';

export interface ExamQuestion {
  id: string;
  prompt: string;
  marks: number;
  sourceIds: string[];
  expectedConcepts: string[];
  modelAnswer: string;
  rubricCriteria?: { id: string; description: string; marks: number; sourceIds: string[] }[];
}

export type ExamMarkingStage =
  | 'SUBMITTED' | 'QUEUED' | 'EXTRACTING' | 'VISUAL_CHECK'
  | 'RETRIEVING_MATERIALS' | 'MARKING' | 'VALIDATING' | 'SAVING'
  | 'COMPLETED' | 'NEEDS_MANUAL_REVIEW' | 'FAILED';

export interface ExamMarkingJob {
  id: string;
  examId: string;
  studentId: string;
  submissionId: string;
  idempotencyKey: string;
  aiProcessingConsented: boolean;
  authVerifiedAt?: string;
  submissionHash?: string;
  rubricFingerprint?: string;
  documentIds?: string[];
  stage: ExamMarkingStage;
  completedStages: ExamMarkingStage[];
  attempt: number;
  createdAt: string;
  updatedAt: string;
  error?: string;
  reviewReason?: string;
}

export interface ExamMarkingReport {
  id: string;
  jobId: string;
  submissionId?: string;
  examId: string;
  studentId: string;
  status: 'COMPLETED' | 'PROVISIONAL' | 'NEEDS_MANUAL_REVIEW';
  generatedAt: string;
  sourceIds: string[];
  rubricFingerprint?: string;
  reviewReason?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNotes?: string;
  provider?: { id: 'victorious-ai-router'; model: string };
  visualVerification?: {
    status: 'VERIFIED' | 'NEEDS_MANUAL_REVIEW' | 'NOT_REQUIRED';
    pages: { page: number; status: 'VERIFIED' | 'NEEDS_MANUAL_REVIEW'; reason?: string }[];
  };
  answerWordCounts: Record<string, number>;
  studyPlan: string[];
  result?: ExamResult;
}

export interface ExamDocumentRecord {
  id: string;
  examId: string;
  ownerId: string;
  kind: 'submission' | 'rubric' | 'reference';
  fileName: string;
  storagePath: string;
  mimeType: string;
  byteSize: number;
  extraction?: {
    pageCount: number;
    text: string;
    containsOcr: boolean;
    handwritingRecognized: false;
    warnings?: string[];
    pages?: { page: number; method: 'digital' | 'ocr' | 'mixed' | 'empty'; text: string; meanConfidence?: number; warnings?: string[] }[];
  };
  verification?: {
    status: 'VERIFIED';
    verifiedBy: string;
    verifiedAt: string;
    pageMappings: { page: number; questionId: string; sourceTextSha256: string; transcription: string }[];
    notes?: string;
  };
  createdAt: string;
}

export interface ExamQuestionResult {
  questionId: string;
  awardedMarks: number;
  maxMarks: number;
  feedback: string;
  matchedConcepts: string[];
  missingConcepts: string[];
  criterionBreakdown?: { criterionId: string; awardedMarks: number; maxMarks: number; evidence: string; rationale: string }[];
}

export interface ExamResult {
  totalScore: number;
  maxScore: number;
  percentage: number;
  band: 'Distinction' | 'Credit' | 'Pass' | 'Needs Review';
  summaryFeedback: string;
  breakdown: ExamQuestionResult[];
  completedAt: string;
  provisional?: boolean;
}

export interface ExamRecord {
  id: string;
  userId: string;
  title: string;
  courseId: string;
  courseName: string;
  sourceIds: string[];
  format: ExamFormat;
  durationMinutes: number;
  questionCount: number;
  difficulty: ExamDifficulty;
  markingOption: MarkingOption;
  status: 'upcoming' | 'in_progress' | 'completed';
  scheduledDate: string;
  questions: ExamQuestion[];
  answers: Record<string, string>;
  result?: ExamResult;
  markingJobId?: string;
  startedAt?: string;
  submittedAt?: string;
  aiProcessingConsented?: boolean;
  aiProcessingConsentAt?: string;
  createdAt: string;
}

export type PostType =
  | 'post'
  | 'article'
  | 'question'
  | 'discussion'
  | 'poll'
  | 'event'
  | 'achievement';

export type AudienceType = 'public' | 'followers' | 'friends' | 'group' | 'private';
export type ReactionKind = 'like' | 'insightful' | 'applaud';

export interface PollOption {
  id: string;
  text: string;
  voterIds: string[];
}

export interface DocumentAttachment {
  name: string;
  fileType: string;
  sizeLabel: string;
}

export interface LinkPreview {
  url: string;
  title: string;
  domain: string;
}

export interface Post {
  id: string;
  authorId: string;
  type: PostType;
  title?: string;
  subtitle?: string;
  body: string;
  coverImage?: string;
  mediaUrls: string[];
  documentAttachment?: DocumentAttachment;
  linkPreview?: LinkPreview;
  references?: string;
  topicTags: string[];
  category: string;
  groupId?: string;
  audience: AudienceType;
  pollOptions?: PollOption[];
  eventRefId?: string;
  status: 'published' | 'draft' | 'archived' | 'removed';
  reactionsByUser: Record<string, ReactionKind>;
  repostUserIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Comment {
  id: string;
  postId: string;
  parentId?: string;
  authorId: string;
  body: string;
  reactionsByUser: Record<string, boolean>;
  createdAt: string;
  updatedAt?: string;
  deleted?: boolean;
}

export interface FollowEdge {
  followerId: string;
  followingId: string;
  createdAt: string;
}

export interface FriendRequest {
  id: string;
  fromUserId: string;
  toUserId: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: string;
}

export interface Friendship {
  id: string;
  userA: string;
  userB: string;
  createdAt: string;
}

export interface BlockEdge {
  blockerId: string;
  blockedId: string;
  createdAt: string;
}

export interface Bookmark {
  userId: string;
  postId: string;
  createdAt: string;
}

export interface Group {
  id: string;
  name: string;
  description: string;
  category: string;
  visibility: 'public' | 'private';
  discoverable: boolean;
  rules: string[];
  institutionSpan: string;
  memberIds: string[];
  pendingIds: string[];
  adminIds: string[];
  coverUrl?: string;
  accentTone: string;
  createdAt: string;
}

export interface EventItem {
  id: string;
  title: string;
  description: string;
  dateTime: string;
  timezone: string;
  format: 'Online' | 'Physical' | 'Hybrid';
  venueOrLink: string;
  organizerId: string;
  groupId?: string;
  visibility: 'public' | 'group';
  attendingIds: string[];
  interestedIds: string[];
  cancelled: boolean;
  createdAt: string;
}

export interface Conversation {
  id: string;
  isGroup: boolean;
  title?: string;
  participantIds: string[];
  mutedBy: string[];
  updatedAt: string;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  replyToId?: string;
  attachment?: {
    kind: 'image' | 'document';
    name: string;
    url: string;
  };
  reactionsByUser: Record<string, string>;
  readBy: string[];
  editedAt?: string;
  deleted?: boolean;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  type:
    | 'follow'
    | 'friend_request'
    | 'friend_accept'
    | 'reaction'
    | 'comment'
    | 'mention'
    | 'repost'
    | 'message'
    | 'group'
    | 'event'
    | 'moderation';
  actorId?: string;
  targetId?: string;
  summary: string;
  read: boolean;
  createdAt: string;
}

export interface ReportItem {
  id: string;
  reporterId: string;
  targetType: 'post' | 'comment' | 'user' | 'group' | 'message';
  targetId: string;
  reason: string;
  details: string;
  status: 'open' | 'resolved' | 'dismissed';
  resolutionNote?: string;
  resolvedBy?: string;
  createdAt: string;
  resolvedAt?: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  target: string;
  detail: string;
  createdAt: string;
}

export interface FeatureFlags {
  enableExams: boolean;
  enableCommunity: boolean;
  enableMessaging: boolean;
  enableRegistration: boolean;
  showAnnouncementBanner: boolean;
}

export interface ThemeSettings {
  brandName: string;
  accentColor: string;
  accentHoverColor: string;
  surfaceTint: 'obsidian' | 'graphite' | 'midnight';
  announcementText: string;
  announcementCtaLabel: string;
}

export interface SiteConfig {
  theme: ThemeSettings;
  features: FeatureFlags;
  texts: Record<string, string>;
  updatedAt: string;
}

export interface AppDatabase {
  siteConfig: SiteConfig;
  users: UserProfile[];
  institutions: Institution[];
  courses: Course[];
  sources: StudySource[];
  exams: ExamRecord[];
  examMarkingJobs: ExamMarkingJob[];
  examMarkingReports: ExamMarkingReport[];
  examDocuments: ExamDocumentRecord[];
  posts: Post[];
  comments: Comment[];
  follows: FollowEdge[];
  friendRequests: FriendRequest[];
  friendships: Friendship[];
  blocks: BlockEdge[];
  bookmarks: Bookmark[];
  groups: Group[];
  events: EventItem[];
  conversations: Conversation[];
  messages: Message[];
  notifications: NotificationItem[];
  reports: ReportItem[];
  auditLogs: AuditLogEntry[];
}
