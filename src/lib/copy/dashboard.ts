export const DASHBOARD_COPY = {
  regionLabel: "Research dashboard",
  packages: {
    label: "Your packages",
    none: "Free version",
    see: "See packages",
    billing: "Billing",
  },
  unavailable: "This information is not available right now. Please try again later.",

  trending: {
    title: "Trending by country",
    subtitle: "Most-published topics in the last 30 days",
    countriesLabel: "Choose a country or region",
    topicsLabel: (name: string) => `Trending topics: ${name}`,
    searchHint: (topic: string, works: number) =>
      `Search for ${topic} (${works.toLocaleString("en-GB")} papers in the last 30 days, OpenAlex)`,
    pause: "Pause rotation",
    resume: "Resume rotation",
    empty: "Trending topics are not available right now.",
  },

  emerging: {
    title: "Emerging research",
    subtitle: "Well-cited articles published in the last three weeks",
    previous: "Previous paper",
    next: "Next paper",
    position: (index: number, total: number) => `Paper ${index} of ${total}`,
    openAccess: "Open access",
    openPaper: "Open the paper",
    searchTopic: "Search this topic",
    empty: "Recent articles are not available right now.",
    source: "Source: OpenAlex",
  },

  recent: {
    title: "Your recent topics",
    subtitle: "Continue where you left off",
    empty: "Your research topics will appear here after your first search.",
    viewAll: "All projects are listed in the sidebar.",
  },

  popular: {
    title: "Frequently searched",
    platformLabel: "Popular this month",
    platformHint: "Topics searched by several researchers on the platform in the last 30 days.",
    ownLabel: "Your most searched",
    ownHint: "Too few shared searches yet, so these are the topics you search most often.",
    trendingLabel: "Trending worldwide",
    trendingHint: "Too few searches yet, so these are the most-published topics worldwide.",
    rank: (rank: number) => `Rank ${rank}`,
    relative: (percent: number) => `Relative popularity ${percent}%`,
    empty: "Popular topics will appear here once there are enough searches.",
  },

  sinceVisit: {
    title: "New since your last visit",
    headline: (count: number, topic: string) =>
      count === 1 ? `1 new paper on ${topic}` : `${count.toLocaleString("en-GB")} new papers on ${topic}`,
    since: (date: string) => `Published since your last visit on ${date}`,
    sinceCapped: (days: number) => `Published in the last ${days} days`,
    totalLabel: (count: number) => `${count === 1 ? "new paper" : "new papers"} across your recent topics`,
    firstVisit: "Welcome. New papers on your recent topics will appear here from your next visit.",
    noTopics: "Search for a topic and new papers on it will appear here from your next visit.",
    none: "No new papers on your recent topics since your last visit. Check back soon.",
    openProject: (topic: string) => `Open ${topic}`,
    openPaper: "Open the paper",
  },

  quick: {
    title: "Quick actions",
    itReport: "Start an IT report",
    itReportHint: "Guided industrial training report",
    presentation: "Create a presentation",
    presentationHint: "Slides from your own files",
    itReportShort: "IT report",
    presentationShort: "Presentation",
    write: "Write a document",
    writeHint: "Dissertation, thesis, paper, report or slides",
    continue: "Continue latest project",
    continueEmpty: "Start a new search",
    continueEmptyHint: "Enter a topic above to begin",
    locked: "needs an upgrade",
  },

  firstVisit: {
    title: "Welcome. Start your first project",
    steps: ["Search a topic, or choose what you want to write.", "Pick the sources you trust.", "Create your document and export it."],
    research: "Find papers",
    write: "Write a document",
  },

  pickUp: {
    title: "Pick up where you left off",
    tabsLabel: "Show",
    recent: "Recent",
    mostSearched: "Most searched",
  },

  sinceVisitCard: {
    count: (n: number) => (n === 1 ? "1 new paper" : `${n.toLocaleString("en-GB")} new papers`),
    viewAll: (n: number) => `View all ${n.toLocaleString("en-GB")}`,
  },

  discover: {
    title: "Discover",
    tabsLabel: "What to discover",
    emerging: "Emerging",
    trending: "Trending",
    countryLabel: "Country or region",
    emergingHint: "Well-cited papers from the last three weeks",
    trendingHint: (country: string) => `Most-published topics in ${country} in the last 30 days. Choose one to search it.`,
  },
};
