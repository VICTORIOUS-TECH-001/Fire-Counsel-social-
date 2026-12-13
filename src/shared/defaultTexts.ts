export interface TextKeyMeta {
  key: string;
  category:
    | 'Brand & Navigation'
    | 'Student Workspace'
    | 'Examination Centre'
    | 'Community Feed'
    | 'Composer & Articles'
    | 'Explore & Institutions'
    | 'Profile & Social'
    | 'Messages & Groups'
    | 'Notifications & Settings';
  label: string;
  defaultValue: string;
}

export const TEXT_DEFINITIONS: TextKeyMeta[] = [
  // Brand & Navigation
  { key: 'brand.name', category: 'Brand & Navigation', label: 'Primary Brand Name', defaultValue: 'Fire Counsel' },
  { key: 'brand.tagline', category: 'Brand & Navigation', label: 'Brand Tagline', defaultValue: 'More Than Learning Law.' },
  { key: 'nav.workspace', category: 'Brand & Navigation', label: 'Nav: Workspace', defaultValue: 'Workspace' },
  { key: 'nav.community', category: 'Brand & Navigation', label: 'Nav: Community', defaultValue: 'Community' },
  { key: 'nav.exams', category: 'Brand & Navigation', label: 'Nav: Examination Centre', defaultValue: 'Exams' },
  { key: 'nav.library', category: 'Brand & Navigation', label: 'Nav: Course Materials', defaultValue: 'Library' },
  { key: 'nav.explore', category: 'Brand & Navigation', label: 'Nav: Explore', defaultValue: 'Explore' },
  { key: 'nav.friends', category: 'Brand & Navigation', label: 'Nav: Friends', defaultValue: 'Friends' },
  { key: 'nav.messages', category: 'Brand & Navigation', label: 'Nav: Messages', defaultValue: 'Messages' },
  { key: 'nav.notifications', category: 'Brand & Navigation', label: 'Nav: Notifications', defaultValue: 'Notifications' },
  { key: 'nav.groups', category: 'Brand & Navigation', label: 'Nav: Groups', defaultValue: 'Groups' },
  { key: 'nav.events', category: 'Brand & Navigation', label: 'Nav: Events', defaultValue: 'Events' },
  { key: 'nav.saved', category: 'Brand & Navigation', label: 'Nav: Saved', defaultValue: 'Saved' },
  { key: 'nav.profile', category: 'Brand & Navigation', label: 'Nav: Profile', defaultValue: 'Profile' },
  { key: 'nav.settings', category: 'Brand & Navigation', label: 'Nav: Settings', defaultValue: 'Settings' },
  { key: 'header.searchPlaceholder', category: 'Brand & Navigation', label: 'Global Search Placeholder', defaultValue: 'Search Fire Counsel...' },
  { key: 'header.createCta', category: 'Brand & Navigation', label: 'Top Bar Primary Action Label', defaultValue: 'Create post' },
  { key: 'footer.adminLink', category: 'Brand & Navigation', label: 'Footer Admin Studio Link Label', defaultValue: 'Admin Studio' },

  // Student Workspace
  { key: 'workspace.greeting', category: 'Student Workspace', label: 'Workspace Greeting Heading', defaultValue: 'Good afternoon' },
  { key: 'workspace.subtitle', category: 'Student Workspace', label: 'Workspace Subtitle', defaultValue: 'Your academic & legal study workspace' },
  { key: 'workspace.kpiWeeklyLabel', category: 'Student Workspace', label: 'KPI 1 Label', defaultValue: 'This week' },
  { key: 'workspace.kpiStreakLabel', category: 'Student Workspace', label: 'KPI 2 Label', defaultValue: 'Study streak' },
  { key: 'workspace.kpiUpcomingLabel', category: 'Student Workspace', label: 'KPI 3 Label', defaultValue: 'Upcoming' },
  { key: 'workspace.continueHeading', category: 'Student Workspace', label: 'Continue Learning Kicker', defaultValue: 'Continue learning' },
  { key: 'workspace.quickAccessTitle', category: 'Student Workspace', label: 'Quick Access Section Heading', defaultValue: 'Quick Access' },
  { key: 'workspace.cardMaterialsTitle', category: 'Student Workspace', label: 'Card 1 Title', defaultValue: 'Course Materials' },
  { key: 'workspace.cardMaterialsDesc', category: 'Student Workspace', label: 'Card 1 Description', defaultValue: 'Cases, notes & statutes' },
  { key: 'workspace.cardExamsTitle', category: 'Student Workspace', label: 'Card 2 Title', defaultValue: 'Examination Centre' },
  { key: 'workspace.cardExamsDesc', category: 'Student Workspace', label: 'Card 2 Description', defaultValue: 'Create & manage exams' },
  { key: 'workspace.cardGroupsTitle', category: 'Student Workspace', label: 'Card 3 Title', defaultValue: 'Reading Groups' },
  { key: 'workspace.cardGroupsDesc', category: 'Student Workspace', label: 'Card 3 Description', defaultValue: 'Join or create a group' },
  { key: 'workspace.cardResultsTitle', category: 'Student Workspace', label: 'Card 4 Title', defaultValue: 'My Results' },
  { key: 'workspace.cardResultsDesc', category: 'Student Workspace', label: 'Card 4 Description', defaultValue: 'View your scores' },
  { key: 'workspace.communityBridgeTitle', category: 'Student Workspace', label: 'Workspace Community Highlights Title', defaultValue: 'From Fire Counsel Community' },

  // Examination Centre
  { key: 'exam.title', category: 'Examination Centre', label: 'Exam Centre Heading', defaultValue: 'Examination Centre' },
  { key: 'exam.subtitle', category: 'Examination Centre', label: 'Exam Centre Subtitle', defaultValue: 'Create, manage and take your examinations' },
  { key: 'exam.createBtn', category: 'Examination Centre', label: 'Create Exam Button', defaultValue: 'Create examination' },
  { key: 'exam.statUpcoming', category: 'Examination Centre', label: 'Exam Stat Upcoming', defaultValue: 'Upcoming' },
  { key: 'exam.statInProgress', category: 'Examination Centre', label: 'Exam Stat In Progress', defaultValue: 'In progress' },
  { key: 'exam.statResults', category: 'Examination Centre', label: 'Exam Stat Results Ready', defaultValue: 'Results ready' },
  { key: 'exam.upcomingHeading', category: 'Examination Centre', label: 'Upcoming Exams Heading', defaultValue: 'Upcoming Examinations' },
  { key: 'exam.builderTitle', category: 'Examination Centre', label: 'Exam Builder Header', defaultValue: 'Create Examination' },
  { key: 'exam.step1Label', category: 'Examination Centre', label: 'Step 1 Label', defaultValue: '1. Select sources' },
  { key: 'exam.step2Label', category: 'Examination Centre', label: 'Step 2 Label', defaultValue: '2. Exam settings' },
  { key: 'exam.coverageLabel', category: 'Examination Centre', label: 'Source Coverage Label', defaultValue: 'Source Coverage' },
  { key: 'exam.generateBtn', category: 'Examination Centre', label: 'Generate Paper Button', defaultValue: 'Generate exam paper' },
  { key: 'exam.submitBtn', category: 'Examination Centre', label: 'Submit Exam Button', defaultValue: 'Submit Examination' },
  { key: 'exam.resultsTitle', category: 'Examination Centre', label: 'Results Header', defaultValue: 'My Results' },
  { key: 'exam.breakdownHeading', category: 'Examination Centre', label: 'Results Breakdown Heading', defaultValue: 'Breakdown' },
  { key: 'exam.feedbackHeading', category: 'Examination Centre', label: 'Results Feedback Heading', defaultValue: 'Feedback' },

  // Community Feed
  { key: 'feed.title', category: 'Community Feed', label: 'Community Feed Heading', defaultValue: 'Community Feed' },
  { key: 'feed.subtitle', category: 'Community Feed', label: 'Community Feed Subtitle', defaultValue: 'Connect across universities, share research & learn together' },
  { key: 'feed.composerPrompt', category: 'Community Feed', label: 'Quick Composer Prompt', defaultValue: "Share an insight, legal analysis, or academic question..." },
  { key: 'feed.storiesTitle', category: 'Community Feed', label: 'Stories / Scholars Strip Title', defaultValue: 'Active Scholars' },
  { key: 'feed.tabForYou', category: 'Community Feed', label: 'Tab: For You', defaultValue: 'For You' },
  { key: 'feed.tabFollowing', category: 'Community Feed', label: 'Tab: Following', defaultValue: 'Following' },
  { key: 'feed.tabFriends', category: 'Community Feed', label: 'Tab: Friends', defaultValue: 'Friends' },
  { key: 'feed.tabLatest', category: 'Community Feed', label: 'Tab: Latest', defaultValue: 'Latest' },
  { key: 'feed.tabAcademic', category: 'Community Feed', label: 'Tab: Academic', defaultValue: 'Academic' },
  { key: 'feed.tabArticles', category: 'Community Feed', label: 'Tab: Articles', defaultValue: 'Articles' },
  { key: 'feed.tabQuestions', category: 'Community Feed', label: 'Tab: Questions', defaultValue: 'Questions' },
  { key: 'feed.emptyTitle', category: 'Community Feed', label: 'Empty Feed Title', defaultValue: 'No posts match this view yet' },
  { key: 'feed.emptyDesc', category: 'Community Feed', label: 'Empty Feed Subtitle', defaultValue: 'Follow scholars from other institutions or publish the first insight.' },
  { key: 'feed.actionLike', category: 'Community Feed', label: 'Post Action: Like', defaultValue: 'Like' },
  { key: 'feed.actionComment', category: 'Community Feed', label: 'Post Action: Comment', defaultValue: 'Comment' },
  { key: 'feed.actionRepost', category: 'Community Feed', label: 'Post Action: Repost', defaultValue: 'Repost' },
  { key: 'feed.actionSave', category: 'Community Feed', label: 'Post Action: Save', defaultValue: 'Save' },

  // Composer & Articles
  { key: 'composer.modalTitle', category: 'Composer & Articles', label: 'Composer Title', defaultValue: 'Create Post' },
  { key: 'composer.publishBtn', category: 'Composer & Articles', label: 'Publish Button', defaultValue: 'Publish Post' },
  { key: 'composer.draftBtn', category: 'Composer & Articles', label: 'Save Draft Button', defaultValue: 'Save Draft' },
  { key: 'composer.articleReferencesLabel', category: 'Composer & Articles', label: 'References Field Label', defaultValue: 'References & Authorities' },

  // Explore & Institutions
  { key: 'explore.title', category: 'Explore & Institutions', label: 'Explore Page Title', defaultValue: 'Explore' },
  { key: 'explore.subtitle', category: 'Explore & Institutions', label: 'Explore Subtitle', defaultValue: 'Discover scholars, institutions, trending debates & events worldwide' },
  { key: 'explore.trendingTitle', category: 'Explore & Institutions', label: 'Trending Section Title', defaultValue: 'Trending Topics' },
  { key: 'explore.peopleTitle', category: 'Explore & Institutions', label: 'Recommended People Title', defaultValue: 'Recommended Scholars & Professionals' },
  { key: 'explore.institutionsTitle', category: 'Explore & Institutions', label: 'Institutions Directory Title', defaultValue: 'Institution Directory' },
  { key: 'explore.suggestInstBtn', category: 'Explore & Institutions', label: 'Suggest Institution Button', defaultValue: 'Suggest an institution' },

  // Profile & Social
  { key: 'profile.followBtn', category: 'Profile & Social', label: 'Follow Button Label', defaultValue: 'Follow' },
  { key: 'profile.followingBtn', category: 'Profile & Social', label: 'Following Button Label', defaultValue: 'Following' },
  { key: 'profile.addFriendBtn', category: 'Profile & Social', label: 'Add Friend Button Label', defaultValue: 'Add Friend' },
  { key: 'profile.messageBtn', category: 'Profile & Social', label: 'Message Button Label', defaultValue: 'Message' },
  { key: 'profile.editBtn', category: 'Profile & Social', label: 'Edit Profile Button Label', defaultValue: 'Edit Profile' },
  { key: 'friends.title', category: 'Profile & Social', label: 'Friends Page Title', defaultValue: 'Friends & Connections' },
  { key: 'friends.subtitle', category: 'Profile & Social', label: 'Friends Page Subtitle', defaultValue: 'Manage friend requests, followers, and cross-university peers' },

  // Messages & Groups
  { key: 'messages.title', category: 'Messages & Groups', label: 'Messages Heading', defaultValue: 'Messages' },
  { key: 'messages.searchPlaceholder', category: 'Messages & Groups', label: 'Messages Search Placeholder', defaultValue: 'Search conversations...' },
  { key: 'messages.inputPlaceholder', category: 'Messages & Groups', label: 'Message Input Placeholder', defaultValue: 'Write a message...' },
  { key: 'groups.title', category: 'Messages & Groups', label: 'Groups Directory Heading', defaultValue: 'Groups & Communities' },
  { key: 'groups.subtitle', category: 'Messages & Groups', label: 'Groups Directory Subtitle', defaultValue: 'Cross-institution study groups, research circles & student societies' },
  { key: 'groups.createBtn', category: 'Messages & Groups', label: 'Create Group Button', defaultValue: 'Create Group' },
  { key: 'events.title', category: 'Messages & Groups', label: 'Events Heading', defaultValue: 'Upcoming Events' },
  { key: 'events.createBtn', category: 'Messages & Groups', label: 'Create Event Button', defaultValue: 'Host Event' },

  // Notifications & Settings
  { key: 'notifications.title', category: 'Notifications & Settings', label: 'Notifications Heading', defaultValue: 'Notifications' },
  { key: 'notifications.markAllBtn', category: 'Notifications & Settings', label: 'Mark All Read Button', defaultValue: 'Mark all read' },
  { key: 'saved.title', category: 'Notifications & Settings', label: 'Saved & Content Heading', defaultValue: 'Saved & My Content' },
  { key: 'settings.title', category: 'Notifications & Settings', label: 'Settings Heading', defaultValue: 'Privacy & Account Settings' },
  { key: 'settings.subtitle', category: 'Notifications & Settings', label: 'Settings Subtitle', defaultValue: 'Control profile visibility, messaging permissions, and account data' },
];

export function buildDefaultTexts(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const item of TEXT_DEFINITIONS) {
    out[item.key] = item.defaultValue;
  }
  return out;
}
