import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  Bell,
  Bookmark,
  CalendarDays,
  Check,
  ExternalLink,
  Flame,
  GraduationCap,
  LayoutDashboard,
  Menu,
  Newspaper,
  Plus,
  Search,
  Sparkles,
  Target,
  TrendingUp,
  UserRound,
  X,
} from 'lucide-react'
import './App.css'

const configuredApiBaseUrl = import.meta.env.VITE_API_URL?.trim()
const API_BASE_URL = (
  configuredApiBaseUrl || (import.meta.env.DEV ? 'http://127.0.0.1:8000' : '')
).replace(/\/+$/, '')

if (!API_BASE_URL && import.meta.env.PROD) {
  throw new Error('VITE_API_URL must be set for the production frontend.')
}

const apiUrl = (path: string) => `${API_BASE_URL}${path}`

type Article = {
  id: number
  category: string
  title: string
  excerpt: string
  source: string
  time: string
  image: string
  accent: string
  url?: string
}

const sampleArticles: Article[] = [
  {
    id: 1,
    category: 'Artificial Intelligence',
    title: 'Inside the new wave of autonomous AI agents',
    excerpt: 'A new generation of models is learning to plan, use tools and complete long-running tasks with less supervision.',
    source: 'Tech Review',
    time: '18 min ago',
    image: 'linear-gradient(135deg, #eee7ff 0%, #a08adf 52%, #514180 100%)',
    accent: '#7352a3',
  },
  {
    id: 2,
    category: 'Software Engineering',
    title: 'How small teams are shipping faster with AI',
    excerpt: 'Engineers are turning pair programming tools into a practical part of planning, testing and code review.',
    source: 'Dev Journal',
    time: '1 hr ago',
    image: 'linear-gradient(135deg, #f5e4f2 0%, #c984b6 52%, #783e6d 100%)',
    accent: '#9a5279',
  },
  {
    id: 3,
    category: 'Cybersecurity',
    title: 'A stronger defence starts with identity',
    excerpt: 'Modern security teams are shifting from perimeter controls to continuous identity verification.',
    source: 'Security Wire',
    time: '3 hrs ago',
    image: 'linear-gradient(135deg, #e9e1fb 0%, #9775c5 55%, #4f347f 100%)',
    accent: '#634296',
  },
]

type GrowthFocus = 'software' | 'data-ai' | 'cloud-security'

type Opportunity = {
  id: string
  title: string
  provider: string
  url: string
  start_at: string
  location: string
  organizer: string
  description: string
  cost: string
  deadline_label?: string
  eligibility?: string
}

const growthTracks: {
  id: GrowthFocus
  title: string
  description: string
  skills: string[]
  project: string
}[] = [
  {
    id: 'software',
    title: 'Software development',
    description: 'Build practical software skills and a portfolio employers can review.',
    skills: ['Python or JavaScript', 'Git and collaboration', 'APIs and testing', 'Deploying projects'],
    project: 'Build a small tool for a Zimbabwean community or business and publish a working demo.',
  },
  {
    id: 'data-ai',
    title: 'Data and AI',
    description: 'Turn data into useful decisions, then learn to build and evaluate AI tools.',
    skills: ['Python and SQL', 'Data analysis and visualisation', 'AI fundamentals', 'Responsible AI evaluation'],
    project: 'Use a public African dataset to answer one practical question and explain your findings.',
  },
  {
    id: 'cloud-security',
    title: 'Cloud and cybersecurity',
    description: 'Learn the foundations for securing and operating modern online services.',
    skills: ['Networking and Linux', 'Cloud fundamentals', 'Identity and access control', 'Secure application basics'],
    project: 'Deploy a small demo app and document the security controls you used.',
  },
]

const growthResources: {
  title: string
  provider: string
  description: string
  url: string
  access: string
  isFree: boolean
  focuses: GrowthFocus[]
}[] = [
  {
    title: 'Interactive coding curriculum',
    provider: 'freeCodeCamp',
    description: 'Learn programming through free, self-paced lessons and practice.',
    url: 'https://www.freecodecamp.org/learn/',
    access: 'Free curriculum',
    isFree: true,
    focuses: ['software', 'data-ai'],
  },
  {
    title: 'Modules and learning paths',
    provider: 'Microsoft Learn',
    description: 'Explore self-directed, step-by-step training for software, AI, data and security.',
    url: 'https://learn.microsoft.com/en-us/training/browse/',
    access: 'Check provider for access details',
    isFree: false,
    focuses: ['software', 'data-ai', 'cloud-security'],
  },
  {
    title: 'Self-paced digital courses',
    provider: 'AWS Skill Builder',
    description: 'AWS lists 900+ free self-paced digital courses. Some immersive learning options require a subscription.',
    url: 'https://skillbuilder.aws/search?page=1&typeId=digital_course',
    access: '900+ free digital courses',
    isFree: true,
    focuses: ['data-ai', 'cloud-security'],
  },
  {
    title: 'Networking and cybersecurity courses',
    provider: 'Cisco Networking Academy',
    description: 'Explore introductory networking and cybersecurity learning; check each course for fees and requirements.',
    url: 'https://www.netacad.com/courses',
    access: 'Check course fees and requirements',
    isFree: false,
    focuses: ['cloud-security'],
  },
]

const opportunityListings = [
  {
    title: 'Tech events near Harare',
    provider: 'Meetup',
    description: 'Browse local technology and career events, groups and online meetups.',
    url: 'https://www.meetup.com/find/?location=zw--Harare',
  },
  {
    title: 'Google Developer Group events',
    provider: 'GDG Community',
    description: 'Find developer meetups and online events; search by location and topic.',
    url: 'https://gdg.community.dev/events/',
  },
  {
    title: 'Online and global hackathons',
    provider: 'Devpost',
    description: 'Browse hackathons and confirm eligibility, deadlines and any entry costs.',
    url: 'https://devpost.com/hackathons',
  },
]

const isGrowthFocus = (value: string | null): value is GrowthFocus =>
  growthTracks.some((track) => track.id === value)

type Task = {
  id: number
  title: string
  category: string
  meta?: string
  done: boolean
}

type Goal = {
  id: number
  title: string
  target: number
  progress: number
  deadline?: string
}

type Reflection = {
  id: number
  entry: string
  created_at?: string
}

type DashboardStats = {
  tasks_total: number
  tasks_completed: number
  task_completion_rate: number
  active_goals: number
  completed_goals: number
  reflection_count: number
  articles_read: number
}

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const formatTodayLabel = () =>
  new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).toUpperCase()

const formatArticlePublishedAt = (value: string) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
}

const formatOpportunityDate = (value: string) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : date.toLocaleString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    })
}

const getOpportunityGoalTitle = (opportunity: Opportunity) =>
  `${opportunity.provider === 'Zindi' ? 'Complete challenge' : 'Attend event'}: ${opportunity.title}`

const getArticleBadge = (category: string) => {
  if (category === 'Zimbabwe') return 'ZW'
  if (category === 'Africa') return 'AF'
  if (category === 'Cybersecurity') return '◆'
  if (category === 'Software Engineering') return '⌘'
  return 'AI'
}

const localDateKey = (date: Date) => [
  date.getFullYear(),
  String(date.getMonth() + 1).padStart(2, '0'),
  String(date.getDate()).padStart(2, '0'),
].join('-')

const decodeVapidPublicKey = (key: string) => {
  const paddedKey = key + '='.repeat((4 - key.length % 4) % 4)
  const binaryKey = window.atob(paddedKey.replace(/-/g, '+').replace(/_/g, '/'))
  const bytes = new Uint8Array(binaryKey.length)
  for (let index = 0; index < binaryKey.length; index += 1) {
    bytes[index] = binaryKey.charCodeAt(index)
  }
  return bytes
}

function App() {
  const [activeNav, setActiveNav] = useState('Today')
  const [articles, setArticles] = useState<Article[]>(sampleArticles)
  const [opportunities, setOpportunities] = useState<Opportunity[]>([])
  const [savedOpportunities, setSavedOpportunities] = useState<Opportunity[]>([])
  const [savedOpportunityIds, setSavedOpportunityIds] = useState<string[]>([])
  const [opportunityActionError, setOpportunityActionError] = useState('')
  const [opportunityBusyId, setOpportunityBusyId] = useState<string | null>(null)
  const [goalOpportunityId, setGoalOpportunityId] = useState<string | null>(null)
  const [opportunitiesFetchedAt, setOpportunitiesFetchedAt] = useState('')
  const [opportunitiesLoading, setOpportunitiesLoading] = useState(false)
  const [opportunitiesError, setOpportunitiesError] = useState('')
  const [opportunitiesWarning, setOpportunitiesWarning] = useState('')
  const [growthFocus, setGrowthFocus] = useState<GrowthFocus>(() => {
    const savedFocus = localStorage.getItem('pattyai_growth_focus')
    return isGrowthFocus(savedFocus) ? savedFocus : 'software'
  })
  const [feedLoading, setFeedLoading] = useState(false)
  const [newsError, setNewsError] = useState('')
  const [todayLabel, setTodayLabel] = useState(formatTodayLabel)
  const [tasks, setTasks] = useState<Task[]>([])
  const [bookmarks, setBookmarks] = useState<number[]>([])
  const [bookmarkError, setBookmarkError] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All')
  const [menuOpen, setMenuOpen] = useState(false)
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [authOpen, setAuthOpen] = useState(() => !localStorage.getItem('pattyai_token'))
  const [authName, setAuthName] = useState('')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authError, setAuthError] = useState('')
  const [authLoading, setAuthLoading] = useState(false)
  const [currentUser, setCurrentUser] = useState<{ name: string; email: string } | null>(() => {
    const saved = localStorage.getItem('pattyai_user')
    return saved ? JSON.parse(saved) : null
  })
  const [taskModalOpen, setTaskModalOpen] = useState(false)
  const [taskTitle, setTaskTitle] = useState('')
  const [taskCategory, setTaskCategory] = useState('Learning')
  const [reflectionModalOpen, setReflectionModalOpen] = useState(false)
  const [reflectionEntry, setReflectionEntry] = useState('')
  const [aiModalOpen, setAiModalOpen] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiArticle, setAiArticle] = useState<Article | null>(null)
  const [aiContent, setAiContent] = useState('')
  const [aiProvider, setAiProvider] = useState('')
  const [goals, setGoals] = useState<Goal[]>([])
  const [goalLoadError, setGoalLoadError] = useState('')
  const [goalActionError, setGoalActionError] = useState('')
  const [goalLoadAttempt, setGoalLoadAttempt] = useState(0)
  const [goalLoadedAttempt, setGoalLoadedAttempt] = useState<number | null>(null)
  const [goalSaving, setGoalSaving] = useState(false)
  const [goalBusyId, setGoalBusyId] = useState<number | null>(null)
  const [goalModalOpen, setGoalModalOpen] = useState(false)
  const [goalTitle, setGoalTitle] = useState('')
  const [goalTarget, setGoalTarget] = useState(1)
  const [goalDeadline, setGoalDeadline] = useState('')
  const [coachOpen, setCoachOpen] = useState(false)
  const [coachReview, setCoachReview] = useState<{
    headline: string
    feedback: string
    action: string
    completion_rate: number
  } | null>(null)
  const [reflections, setReflections] = useState<Reflection[]>([])
  const [journalOpen, setJournalOpen] = useState(false)
  const [dashboardStats, setDashboardStats] = useState<DashboardStats | null>(null)
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [reminderOpen, setReminderOpen] = useState(false)
  const [reminderError, setReminderError] = useState('')
  const [reminderSaving, setReminderSaving] = useState(false)
  const [reminderEnabled, setReminderEnabled] = useState(
    () => localStorage.getItem('pattyai_webpush_enabled') === 'true',
  )
  const [reminderTime, setReminderTime] = useState(
    () => localStorage.getItem('pattyai_webpush_time') || '08:00',
  )
  const goalsLoading = !authOpen && !goalLoadError && goalLoadedAttempt !== goalLoadAttempt
  const selectedGrowthTrack = growthTracks.find((track) => track.id === growthFocus) || growthTracks[0]

  const filteredArticles = useMemo(() => {
    return articles.filter((article) => {
      const matchesCategory = category === 'All' || article.category === category
      const matchesSearch =
        !search ||
        article.title.toLowerCase().includes(search.toLowerCase()) ||
        article.excerpt.toLowerCase().includes(search.toLowerCase())
      const matchesSaved = activeNav !== 'Saved' || bookmarks.includes(article.id)
      return matchesCategory && matchesSearch && matchesSaved
    })
  }, [activeNav, articles, bookmarks, category, search])

  useEffect(() => {
    const captureInstallPrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', captureInstallPrompt)
    return () => window.removeEventListener('beforeinstallprompt', captureInstallPrompt)
  }, [])

  useEffect(() => {
    let timeoutId = 0
    const updateAtMidnight = () => {
      const now = new Date()
      const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      timeoutId = window.setTimeout(() => {
        setTodayLabel(formatTodayLabel())
        updateAtMidnight()
      }, nextMidnight.getTime() - now.getTime() + 1000)
    }
    updateAtMidnight()
    return () => window.clearTimeout(timeoutId)
  }, [])

  useEffect(() => {
    if (authOpen) return
    const token = localStorage.getItem('pattyai_token')
    if (!token) return

    fetch(apiUrl('/api/tasks'), {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((response) => response.ok ? response.json() : [])
      .then((loadedTasks: Array<{ id: number; title: string; category: string; done: number | boolean }>) => {
        setTasks(loadedTasks.map((task) => ({
          ...task,
          done: Boolean(task.done),
          meta: `${task.category} · Today`,
        })))
      })
      .catch(() => setTasks([]))

    fetch(apiUrl('/api/bookmarks'), {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((response) => response.ok ? response.json() : [])
      .then((savedArticles: Array<{ id: number }>) => setBookmarks(savedArticles.map((article) => article.id)))
      .catch(() => setBookmarkError('Could not load saved articles. Check the API connection and try again.'))

    fetch(apiUrl('/api/opportunities/saved'), {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (response) => {
        const detail = await response.json().catch(() => null)
        if (!response.ok) throw new Error(detail?.detail || 'Could not load saved opportunities.')
        return detail as Opportunity[]
      })
      .then((savedOpportunities: Opportunity[]) => {
        setSavedOpportunities(savedOpportunities)
        setSavedOpportunityIds(savedOpportunities.map((item) => item.id))
      })
      .catch((error: unknown) => setOpportunityActionError(
        error instanceof Error ? error.message : 'Could not load saved opportunities.',
      ))

    fetch(apiUrl('/api/reflections'), {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((response) => response.ok ? response.json() : [])
      .then((loadedReflections: Reflection[]) => setReflections(loadedReflections))
      .catch(() => setReflections([]))

    fetch(apiUrl('/api/dashboard'), {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((response) => response.ok ? response.json() : null)
      .then((loadedStats: DashboardStats | null) => setDashboardStats(loadedStats))
      .catch(() => setDashboardStats(null))
  }, [authOpen])

  useEffect(() => {
    if (authOpen) return
    const token = localStorage.getItem('pattyai_token')
    fetch(apiUrl('/api/goals'), {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((response) => {
        if (!response.ok) throw new Error(`Could not load goals (HTTP ${response.status}).`)
        return response.json()
      })
      .then((loadedGoals: Goal[]) => {
        setGoals(loadedGoals)
        setGoalLoadError('')
      })
      .catch((error: unknown) => {
        setGoalLoadError(error instanceof Error && error.message !== 'Failed to fetch'
          ? error.message
          : 'Could not load goals. Check the API connection and try again.')
      })
      .finally(() => setGoalLoadedAttempt(goalLoadAttempt))
  }, [authOpen, goalLoadAttempt])

  const toggleTask = async (id: number) => {
    const task = tasks.find((item) => item.id === id)
    if (!task) return

    const token = localStorage.getItem('pattyai_token')
    const response = await fetch(apiUrl(`/api/tasks/${id}`), {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ done: !task.done }),
    })
    if (response.ok) {
      setTasks((current) => current.map((item) => item.id === id ? { ...item, done: !item.done } : item))
      void refreshDashboard()
    }
  }

  const createTask = async (event: FormEvent) => {
    event.preventDefault()
    const token = localStorage.getItem('pattyai_token')
    const response = await fetch(apiUrl('/api/tasks'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ title: taskTitle, category: taskCategory }),
    })
    if (response.ok) {
      const created = await response.json()
      setTasks((current) => [...current, { ...created, done: false, meta: `${created.category} · Today` }])
      setTaskTitle('')
      setTaskModalOpen(false)
      void refreshDashboard()
    }
  }

  const deleteTask = async (id: number) => {
    const token = localStorage.getItem('pattyai_token')
    const response = await fetch(apiUrl(`/api/tasks/${id}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    })
    if (response.ok) {
      setTasks((current) => current.filter((task) => task.id !== id))
      void refreshDashboard()
    }
  }

  const createGoal = async (event: FormEvent) => {
    event.preventDefault()
    setGoalActionError('')
    const token = localStorage.getItem('pattyai_token')
    if (!token) {
      setGoalActionError('Please sign in again before creating a goal.')
      return
    }

    setGoalSaving(true)
    try {
      const response = await fetch(apiUrl('/api/goals'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: goalTitle,
          target: goalTarget,
          deadline: goalDeadline || null,
        }),
      })
      if (!response.ok) throw new Error(`Could not create goal (HTTP ${response.status}).`)
      const created = await response.json()
      setGoals((current) => [...current, created])
      setGoalTitle('')
      setGoalTarget(1)
      setGoalDeadline('')
      setGoalLoadError('')
      setGoalModalOpen(false)
      void refreshDashboard()
    } catch (error) {
      setGoalActionError(error instanceof Error && error.message !== 'Failed to fetch'
        ? error.message
        : 'Could not create goal. Check the API connection and try again.')
    } finally {
      setGoalSaving(false)
    }
  }

  const advanceGoal = async (goal: Goal) => {
    if (goal.progress >= goal.target || goalBusyId !== null) return
    setGoalActionError('')
    const token = localStorage.getItem('pattyai_token')
    if (!token) {
      setGoalActionError('Please sign in again before updating a goal.')
      return
    }

    const progress = Math.min(goal.target, goal.progress + 1)
    setGoalBusyId(goal.id)
    try {
      const response = await fetch(apiUrl(`/api/goals/${goal.id}`), {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ progress }),
      })
      if (!response.ok) throw new Error(`Could not update goal (HTTP ${response.status}).`)
      const updated = await response.json()
      setGoals((current) => current.map((item) => item.id === goal.id ? updated : item))
      void refreshDashboard()
    } catch (error) {
      setGoalActionError(error instanceof Error && error.message !== 'Failed to fetch'
        ? error.message
        : 'Could not update goal. Check the API connection and try again.')
    } finally {
      setGoalBusyId(null)
    }
  }

  const deleteGoal = async (id: number) => {
    if (goalBusyId !== null) return
    setGoalActionError('')
    const token = localStorage.getItem('pattyai_token')
    if (!token) {
      setGoalActionError('Please sign in again before deleting a goal.')
      return
    }

    setGoalBusyId(id)
    try {
      const response = await fetch(apiUrl(`/api/goals/${id}`), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!response.ok) throw new Error(`Could not delete goal (HTTP ${response.status}).`)
      setGoals((current) => current.filter((goal) => goal.id !== id))
      void refreshDashboard()
    } catch (error) {
      setGoalActionError(error instanceof Error && error.message !== 'Failed to fetch'
        ? error.message
        : 'Could not delete goal. Check the API connection and try again.')
    } finally {
      setGoalBusyId(null)
    }
  }

  const retryGoals = () => {
    setGoalLoadError('')
    setGoalLoadAttempt((attempt) => attempt + 1)
  }

  const openGoalModal = () => {
    setGoalActionError('')
    setGoalModalOpen(true)
  }

  const openCoach = async () => {
    const token = localStorage.getItem('pattyai_token')
    setCoachOpen(true)
    const response = await fetch(apiUrl('/api/coach/review'), {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (response.ok) {
      setCoachReview(await response.json())
    }
  }

  const installApp = async () => {
    if (!installPrompt) return
    await installPrompt.prompt()
    const choice = await installPrompt.userChoice
    if (choice.outcome === 'accepted') setInstallPrompt(null)
  }

  const saveReminder = async (event: FormEvent) => {
    event.preventDefault()
    setReminderError('')
    setReminderSaving(true)
    const token = localStorage.getItem('pattyai_token')

    try {
      if (!token) throw new Error('Please sign in again before changing notification settings.')

      if (reminderEnabled) {
        if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
          throw new Error('Push notifications are not supported by this browser.')
        }

        const permission = Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission()
        if (permission !== 'granted') throw new Error('Allow browser notifications to receive the daily briefing.')

        const keyResponse = await fetch(apiUrl('/api/notifications/vapid-public-key'))
        const keyData = await keyResponse.json()
        if (!keyResponse.ok) throw new Error(keyData.detail || 'Push notifications are not configured on the server.')

        const registration = await navigator.serviceWorker.ready
        let subscription = await registration.pushManager.getSubscription()
        if (!subscription) {
          subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: decodeVapidPublicKey(keyData.public_key),
          })
        }

        const saveResponse = await fetch(apiUrl('/api/notifications/subscription'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            subscription: subscription.toJSON(),
            timezone_name: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
            daily_time: reminderTime,
          }),
        })
        const saveData = await saveResponse.json().catch(() => null)
        if (!saveResponse.ok) throw new Error(saveData?.detail || 'Could not enable the daily briefing.')
        localStorage.setItem('pattyai_webpush_enabled', 'true')
        setReminderEnabled(true)
      } else {
        if ('serviceWorker' in navigator && 'PushManager' in window) {
          const registration = await navigator.serviceWorker.ready
          const subscription = await registration.pushManager.getSubscription()
          if (subscription) {
            const deleteResponse = await fetch(apiUrl('/api/notifications/subscription'), {
              method: 'DELETE',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({ endpoint: subscription.endpoint }),
            })
            if (!deleteResponse.ok) throw new Error('Could not disable the daily briefing on the server.')
            await subscription.unsubscribe()
          }
        }
        localStorage.setItem('pattyai_webpush_enabled', 'false')
        setReminderEnabled(false)
      }

      localStorage.setItem('pattyai_webpush_time', reminderTime)
      setReminderOpen(false)
    } catch (error) {
      setReminderError(error instanceof Error ? error.message : 'Could not update notification settings.')
    } finally {
      setReminderSaving(false)
    }
  }

  const closeReminderModal = () => {
    setReminderEnabled(localStorage.getItem('pattyai_webpush_enabled') === 'true')
    setReminderTime(localStorage.getItem('pattyai_webpush_time') || '08:00')
    setReminderError('')
    setReminderOpen(false)
  }

  const saveReflection = async (event: FormEvent) => {
    event.preventDefault()
    const token = localStorage.getItem('pattyai_token')
    const response = await fetch(apiUrl('/api/reflections'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ entry: reflectionEntry }),
    })
    if (response.ok) {
      const created = await response.json()
      setReflections((current) => [{ ...created, created_at: new Date().toISOString() }, ...current])
      setReflectionEntry('')
      setReflectionModalOpen(false)
      void refreshDashboard()
    }
  }

  const refreshDashboard = async () => {
    const token = localStorage.getItem('pattyai_token')
    const response = await fetch(apiUrl('/api/dashboard'), {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (response.ok) setDashboardStats(await response.json())
  }

  const deleteReflection = async (id: number) => {
    const token = localStorage.getItem('pattyai_token')
    const response = await fetch(apiUrl(`/api/reflections/${id}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    })
    if (response.ok) {
      setReflections((current) => current.filter((reflection) => reflection.id !== id))
      void refreshDashboard()
    }
  }

  const runAI = async (article: Article, mode: 'summary' | 'explain') => {
    setAiArticle(article)
    setAiModalOpen(true)
    setAiLoading(true)
    setAiContent('')

    const token = localStorage.getItem('pattyai_token')
    try {
      await fetch(apiUrl(`/api/articles/${article.id}/read`), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      })
      void refreshDashboard()

      const response = await fetch(apiUrl(`/api/articles/${article.id}/ai`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ mode }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.detail || 'AI assistance is unavailable')
      setAiContent(data.content)
      setAiProvider(data.provider)
    } catch (error) {
      setAiContent(error instanceof Error ? error.message : 'AI assistance is unavailable')
      setAiProvider('PattyAI')
    } finally {
      setAiLoading(false)
    }
  }

  const toggleBookmark = async (id: number) => {
    const alreadySaved = bookmarks.includes(id)
    const token = localStorage.getItem('pattyai_token')
    setBookmarkError('')
    try {
      const response = await fetch(apiUrl(`/api/bookmarks/${id}`), {
        method: alreadySaved ? 'DELETE' : 'POST',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!response.ok) {
        const detail = await response.json().catch(() => null)
        throw new Error(detail?.detail || 'Could not update saved articles.')
      }
      setBookmarks((current) => alreadySaved
        ? current.filter((item) => item !== id)
        : [...current, id])
    } catch (error) {
      setBookmarkError(error instanceof Error ? error.message : 'Could not update saved articles.')
    }
  }

  const loadArticles = useCallback(async (refresh = false): Promise<Article[] | null> => {
    setFeedLoading(true)
    setNewsError('')
    try {
      if (refresh) {
        const refreshResponse = await fetch(apiUrl('/api/articles/refresh'), { method: 'POST' })
        if (!refreshResponse.ok) throw new Error(`Could not refresh the news feed (HTTP ${refreshResponse.status}).`)
      }

      const response = await fetch(apiUrl('/api/articles?limit=30'))
      if (!response.ok) throw new Error(`Could not load the news feed (HTTP ${response.status}).`)

      const loaded = await response.json() as Array<{
        id: number
        category: string
        title: string
        excerpt: string
        source: string
        url: string
        published_at: string
      }>

      const loadedArticles = loaded.map((article) => {
        const accent = article.category === 'Zimbabwe'
            ? '#704095'
          : article.category === 'Africa'
              ? '#9755a5'
            : article.category === 'Cybersecurity'
            ? '#634296'
          : article.category === 'Software Engineering'
              ? '#9a5279'
              : '#7352a3'
        const image = article.category === 'Zimbabwe'
            ? 'linear-gradient(135deg, #f0e2f6 0%, #ba8dcc 55%, #704095 100%)'
          : article.category === 'Africa'
              ? 'linear-gradient(135deg, #fae3f2 0%, #d78abb 55%, #8c447e 100%)'
            : article.category === 'Cybersecurity'
            ? 'linear-gradient(135deg, #e9e1fb 0%, #9775c5 55%, #4f347f 100%)'
          : article.category === 'Software Engineering'
              ? 'linear-gradient(135deg, #f5e4f2 0%, #c984b6 52%, #783e6d 100%)'
              : 'linear-gradient(135deg, #eee7ff 0%, #a08adf 52%, #514180 100%)'

        return {
          ...article,
          time: article.published_at ? formatArticlePublishedAt(article.published_at) : 'Recently',
          image,
          accent,
        }
      })
      setArticles(loadedArticles)
      if (refresh) localStorage.setItem('pattyai_news_refresh_date', localDateKey(new Date()))
      return loadedArticles
    } catch (error) {
      setArticles([])
      setNewsError(error instanceof Error && error.message !== 'Failed to fetch'
        ? error.message
        : 'Could not load today’s news. Check the API connection and try again.')
      return null
    } finally {
      setFeedLoading(false)
    }
  }, [])

  const loadOpportunities = useCallback(async (refresh = false) => {
    setOpportunitiesLoading(true)
    setOpportunitiesError('')
    setOpportunitiesWarning('')
    try {
      const response = await fetch(
        apiUrl(`/api/opportunities/events${refresh ? '?refresh=true' : ''}`),
      )
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(result?.detail || `Could not load opportunities (HTTP ${response.status}).`)
      }
      setOpportunities(result.opportunities as Opportunity[])
      setOpportunitiesFetchedAt(result.fetched_at || '')
      setOpportunitiesWarning(result.warning || '')
    } catch (error) {
      setOpportunitiesError(error instanceof Error
        ? error.message
        : 'Could not load current opportunities. Please try again.')
    } finally {
      setOpportunitiesLoading(false)
    }
  }, [])

  const toggleSavedOpportunity = async (opportunity: Opportunity) => {
    const token = localStorage.getItem('pattyai_token')
    if (!token) {
      setOpportunityActionError('Sign in to save opportunities to your account.')
      return
    }

    const isSaved = savedOpportunityIds.includes(opportunity.id)
    setOpportunityActionError('')
    setOpportunityBusyId(opportunity.id)
    try {
      const response = await fetch(apiUrl('/api/opportunities/saved'), {
        method: isSaved ? 'DELETE' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(isSaved ? { id: opportunity.id } : opportunity),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(result?.detail || `Could not ${isSaved ? 'remove' : 'save'} this opportunity.`)
      }
      setSavedOpportunityIds((current) => isSaved
        ? current.filter((id) => id !== opportunity.id)
        : [...current, opportunity.id])
      setSavedOpportunities((current) => isSaved
        ? current.filter((item) => item.id !== opportunity.id)
        : [opportunity, ...current])
    } catch (error) {
      setOpportunityActionError(error instanceof Error
        ? error.message
        : 'Could not update your saved opportunities.')
    } finally {
      setOpportunityBusyId(null)
    }
  }

  const addOpportunityToGoals = async (opportunity: Opportunity) => {
    const token = localStorage.getItem('pattyai_token')
    if (!token) {
      setOpportunityActionError('Sign in to add opportunities to your goals.')
      return
    }
    const title = getOpportunityGoalTitle(opportunity)
    if (goals.some((goal) => goal.title === title)) {
      setOpportunityActionError('This opportunity is already in your goals.')
      return
    }

    const date = new Date(opportunity.start_at)
    const deadline = Number.isNaN(date.getTime())
      ? null
      : [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, '0'),
        String(date.getDate()).padStart(2, '0'),
      ].join('-')

    setOpportunityActionError('')
    setGoalOpportunityId(opportunity.id)
    try {
      const response = await fetch(apiUrl('/api/goals'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ title, target: 1, deadline }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(result?.detail || 'Could not add this opportunity to your goals.')
      }
      setGoals((current) => [...current, result as Goal])
      setGoalLoadError('')
      setGoalLoadedAttempt(goalLoadAttempt)
      void refreshDashboard()
    } catch (error) {
      setOpportunityActionError(error instanceof Error
        ? error.message
        : 'Could not add this opportunity to your goals.')
    } finally {
      setGoalOpportunityId(null)
    }
  }

  useEffect(() => {
    let active = true
    const loadTodayNews = async () => {
      const today = localDateKey(new Date())
      const alreadyRefreshed = localStorage.getItem('pattyai_news_refresh_date') === today
      const loaded = await loadArticles(!alreadyRefreshed)
      if (active && loaded !== null && !alreadyRefreshed) {
        localStorage.setItem('pattyai_news_refresh_date', today)
      }
    }
    void loadTodayNews()
    return () => { active = false }
  }, [loadArticles])

  useEffect(() => {
    let timeoutId = 0
    const scheduleMorningRefresh = () => {
      const now = new Date()
      const nextRefresh = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 8, 0, 0, 0)
      if (nextRefresh <= now) nextRefresh.setDate(nextRefresh.getDate() + 1)
      timeoutId = window.setTimeout(async () => {
        await loadArticles(true)
        scheduleMorningRefresh()
      }, nextRefresh.getTime() - now.getTime())
    }
    scheduleMorningRefresh()
    return () => window.clearTimeout(timeoutId)
  }, [loadArticles])

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const handleServiceWorkerMessage = (event: MessageEvent<{ type?: string }>) => {
      if (event.data?.type === 'pattyai-daily-news-updated') void loadArticles()
      if (event.data?.type === 'pattyai-open-daily-news') setActiveNav('Today')
    }
    navigator.serviceWorker.addEventListener('message', handleServiceWorkerMessage)
    return () => navigator.serviceWorker.removeEventListener('message', handleServiceWorkerMessage)
  }, [loadArticles])

  const submitAuth = async (event: FormEvent) => {
    event.preventDefault()
    setAuthError('')
    setAuthLoading(true)

    try {
      const endpoint = authMode === 'register' ? '/api/auth/register' : '/api/auth/login'
      const body = authMode === 'register'
        ? { name: authName, email: authEmail, password: authPassword }
        : { email: authEmail, password: authPassword }

      const response = await fetch(apiUrl(endpoint), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Unable to continue')
      }

      localStorage.setItem('pattyai_token', data.token)
      localStorage.setItem('pattyai_user', JSON.stringify(data.user))
      setCurrentUser(data.user)
      setGoalLoadError('')
      setGoalLoadAttempt((attempt) => attempt + 1)
      setAuthOpen(false)
      setAuthPassword('')
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Unable to continue')
    } finally {
      setAuthLoading(false)
    }
  }

  const logout = async () => {
    const token = localStorage.getItem('pattyai_token')
    if (token) {
      await fetch(apiUrl('/api/auth/logout'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => undefined)
    }
    localStorage.removeItem('pattyai_token')
    localStorage.removeItem('pattyai_user')
    setCurrentUser(null)
    setAuthOpen(true)
  }

  return (
    <>
      {taskModalOpen && (
        <div className="dialog-overlay" role="presentation" onMouseDown={() => setTaskModalOpen(false)}>
          <form className="dialog-card" onSubmit={createTask} onMouseDown={(event) => event.stopPropagation()}>
            <p className="eyebrow">NEW PRIORITY</p>
            <h2>Add a task</h2>
            <label>
              <span>Task</span>
              <input value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)} placeholder="What needs to get done?" required />
            </label>
            <label>
              <span>Category</span>
              <select value={taskCategory} onChange={(event) => setTaskCategory(event.target.value)}>
                <option>Learning</option>
                <option>Reading</option>
                <option>Growth</option>
                <option>Work</option>
              </select>
            </label>
            <div className="dialog-actions">
              <button type="button" className="dialog-cancel" onClick={() => setTaskModalOpen(false)}>Cancel</button>
              <button type="submit" className="dialog-submit">Add task</button>
            </div>
          </form>
        </div>
      )}

      {reflectionModalOpen && (
        <div className="dialog-overlay" role="presentation" onMouseDown={() => setReflectionModalOpen(false)}>
          <form className="dialog-card" onSubmit={saveReflection} onMouseDown={(event) => event.stopPropagation()}>
            <p className="eyebrow">DAILY REFLECTION</p>
            <h2>What did you learn today?</h2>
            <div className="reflection-prompts">
              {[
                'What did I accomplish?',
                'What distracted me?',
                'What will I improve tomorrow?',
              ].map((prompt) => (
                <button
                  type="button"
                  key={prompt}
                  onClick={() => setReflectionEntry((current) => current ? `${current}\n${prompt} ` : `${prompt} `)}
                >
                  {prompt}
                </button>
              ))}
            </div>
            <textarea
              value={reflectionEntry}
              onChange={(event) => setReflectionEntry(event.target.value)}
              placeholder="Write honestly about what you accomplished, struggled with and will improve..."
              required
            />
            <div className="dialog-actions">
              <button type="button" className="dialog-cancel" onClick={() => setReflectionModalOpen(false)}>Cancel</button>
              <button type="submit" className="dialog-submit">Save reflection</button>
            </div>
          </form>
        </div>
      )}

      {goalModalOpen && (
        <div className="dialog-overlay" role="presentation" onMouseDown={() => setGoalModalOpen(false)}>
          <form className="dialog-card" onSubmit={createGoal} onMouseDown={(event) => event.stopPropagation()}>
            <p className="eyebrow">PERSONAL GOAL</p>
            <h2>Create a measurable goal</h2>
            <label>
              <span>Goal</span>
              <input value={goalTitle} onChange={(event) => setGoalTitle(event.target.value)} placeholder="Complete 20 focused learning sessions" required />
            </label>
            <label>
              <span>Target count</span>
              <input type="number" min="1" max="365" value={goalTarget} onChange={(event) => setGoalTarget(Number(event.target.value))} required />
            </label>
            <label>
              <span>Deadline</span>
              <input type="date" value={goalDeadline} onChange={(event) => setGoalDeadline(event.target.value)} />
            </label>
            {goalActionError && <p className="goal-error" role="alert">{goalActionError}</p>}
            <div className="dialog-actions">
              <button type="button" className="dialog-cancel" onClick={() => setGoalModalOpen(false)}>Cancel</button>
              <button type="submit" className="dialog-submit" disabled={goalSaving}>{goalSaving ? 'Creating…' : 'Create goal'}</button>
            </div>
          </form>
        </div>
      )}

      {coachOpen && (
        <div className="dialog-overlay" role="presentation" onMouseDown={() => setCoachOpen(false)}>
          <article className="coach-dialog" onMouseDown={(event) => event.stopPropagation()}>
            <div className="coach-header">
              <div className="coach-badge"><Target size={15} /> ACCOUNTABILITY COACH</div>
              <button type="button" onClick={() => setCoachOpen(false)} aria-label="Close"><X size={18} /></button>
            </div>
            {coachReview ? (
              <>
                <h2>{coachReview.headline}</h2>
                <p>{coachReview.feedback}</p>
                <div className="coach-action">
                  <strong>Required next action</strong>
                  <span>{coachReview.action}</span>
                </div>
                <div className="coach-rate">Task completion: <strong>{coachReview.completion_rate}%</strong></div>
              </>
            ) : (
              <div className="ai-loading">Reviewing your commitments…</div>
            )}
          </article>
        </div>
      )}

      {reminderOpen && (
        <div className="dialog-overlay" role="presentation" onMouseDown={() => { if (!reminderSaving) closeReminderModal() }}>
          <form className="dialog-card" onSubmit={saveReminder} onMouseDown={(event) => event.stopPropagation()}>
            <p className="eyebrow">DAILY NEWS</p>
            <h2>Get your morning briefing</h2>
            <label className="reminder-toggle">
              <span>
                <strong>Enable daily briefing</strong>
                <small>Get the latest tech headline, even when PattyAI is closed</small>
              </span>
              <input
                type="checkbox"
                checked={reminderEnabled}
                onChange={(event) => setReminderEnabled(event.target.checked)}
              />
            </label>
            <label>
              <span>Briefing time</span>
              <input type="time" value={reminderTime} onChange={(event) => setReminderTime(event.target.value)} />
            </label>
            <p className="notification-note">
              Uses your local timezone. The browser must allow notifications, and the PattyAI API server must be running at the scheduled time.
            </p>
            {reminderError && <p className="auth-error" role="alert">{reminderError}</p>}
            <div className="dialog-actions">
              <button type="button" className="dialog-cancel" onClick={closeReminderModal} disabled={reminderSaving}>Cancel</button>
              <button type="submit" className="dialog-submit" disabled={reminderSaving}>
                {reminderSaving ? 'Saving…' : 'Save briefing'}
              </button>
            </div>
          </form>
        </div>
      )}

      {journalOpen && (
        <div className="dialog-overlay" role="presentation" onMouseDown={() => setJournalOpen(false)}>
          <article className="journal-dialog" onMouseDown={(event) => event.stopPropagation()}>
            <div className="coach-header">
              <div className="coach-badge"><UserRound size={15} /> PRIVATE JOURNAL</div>
              <button type="button" onClick={() => setJournalOpen(false)} aria-label="Close"><X size={18} /></button>
            </div>
            <h2>Reflection history</h2>
            {reflections.length === 0 ? (
              <div className="journal-empty">No reflections saved yet.</div>
            ) : (
              <div className="journal-list">
                {reflections.map((reflection) => (
                  <div className="journal-entry" key={reflection.id}>
                    <div>
                      <strong>{reflection.created_at ? new Date(reflection.created_at).toLocaleDateString() : 'Recent entry'}</strong>
                      <p>{reflection.entry}</p>
                    </div>
                    <button type="button" onClick={() => void deleteReflection(reflection.id)} aria-label="Delete reflection">
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </article>
        </div>
      )}

      {aiModalOpen && aiArticle && (
        <div className="dialog-overlay" role="presentation" onMouseDown={() => setAiModalOpen(false)}>
          <article className="ai-dialog" onMouseDown={(event) => event.stopPropagation()}>
            <div className="ai-dialog-header">
              <div className="ai-badge"><Sparkles size={15} /> AI LEARNING ASSISTANT</div>
              <button type="button" onClick={() => setAiModalOpen(false)} aria-label="Close"><X size={18} /></button>
            </div>
            <p className="eyebrow">{aiArticle.category}</p>
            <h2>{aiArticle.title}</h2>
            {aiLoading ? (
              <div className="ai-loading">Preparing the explanation…</div>
            ) : (
              <>
                <div className="ai-disclaimer">AI-generated analysis · {aiProvider}</div>
                <div className="ai-content">{aiContent}</div>
              </>
            )}
            <div className="ai-actions">
              <button type="button" onClick={() => void runAI(aiArticle, 'summary')}>Summarise</button>
              <button type="button" onClick={() => void runAI(aiArticle, 'explain')}>Explain simply</button>
              {aiArticle.url && (
                <a href={aiArticle.url} target="_blank" rel="noreferrer">Read original</a>
              )}
            </div>
          </article>
        </div>
      )}

      {authOpen && (
        <div className="auth-overlay">
          <form className="auth-card" onSubmit={submitAuth}>
            <div className="auth-brand"><Sparkles size={18} /><strong>PattyAI</strong></div>
            <p className="eyebrow">{authMode === 'login' ? 'WELCOME BACK' : 'START YOUR JOURNEY'}</p>
            <h2>{authMode === 'login' ? 'Sign in to PattyAI' : 'Create your account'}</h2>

            {authMode === 'register' && (
              <label>
                <span>Full name</span>
                <input value={authName} onChange={(event) => setAuthName(event.target.value)} placeholder="Alex Okoro" required />
              </label>
            )}
            <label>
              <span>Email address</span>
              <input type="email" value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} placeholder="you@example.com" required />
            </label>
            <label>
              <span>Password</span>
              <input type="password" value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} placeholder="At least 8 characters" required minLength={8} />
            </label>

            {authError && <div className="auth-error">{authError}</div>}

            <button className="auth-submit" type="submit" disabled={authLoading}>
              {authLoading ? 'Please wait…' : authMode === 'login' ? 'Sign in' : 'Create account'}
            </button>
            <button
              type="button"
              className="auth-switch"
              onClick={() => {
                setAuthError('')
                setAuthMode(authMode === 'login' ? 'register' : 'login')
              }}
            >
              {authMode === 'login' ? 'New to PattyAI? Create an account' : 'Already have an account? Sign in'}
            </button>
          </form>
        </div>
      )}

      <div className="app-shell">
      <aside className={menuOpen ? 'sidebar open' : 'sidebar'}>
        <div className="brand">
          <div className="brand-mark"><Sparkles size={19} /></div>
          <span>PattyAI</span>
          <button className="close-menu" onClick={() => setMenuOpen(false)} aria-label="Close menu"><X size={20} /></button>
        </div>

        <nav className="main-nav" aria-label="Main navigation">
          {[
            { label: 'Today', icon: LayoutDashboard },
            { label: 'Discover', icon: Newspaper },
            { label: 'Grow', icon: TrendingUp },
            { label: 'Saved', icon: Bookmark },
            { label: 'Learning', icon: Sparkles },
            { label: 'Goals', icon: Target },
          ].map(({ label, icon: Icon }) => (
            <button
              key={label}
              className={activeNav === label ? 'nav-item active' : 'nav-item'}
              onClick={() => {
                setActiveNav(label)
                setMenuOpen(false)
                if (label === 'Grow' && !opportunitiesFetchedAt && !opportunitiesLoading && !opportunitiesError) {
                  void loadOpportunities()
                }
              }}
            >
              <Icon size={18} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="streak-card">
          <div className="streak-icon"><Flame size={18} /></div>
          <div>
            <strong>7 day streak</strong>
            <span>Keep it going</span>
          </div>
        </div>

        <div className="profile">
          <div className="avatar">{currentUser?.name?.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase() || 'AO'}</div>
          <div className="profile-copy">
            <strong>{currentUser?.name || 'Alex Okoro'}</strong>
            <span>Personal account</span>
          </div>
          <button className="logout-button" type="button" onClick={logout} title="Sign out">Sign out</button>
        </div>
      </aside>

      {menuOpen && <button className="backdrop" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}

      <main className="main-content">
        <header className="topbar">
          <button className="menu-button" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Menu size={21} /></button>
          <div>
            <p className="eyebrow">{todayLabel}</p>
            <h1>Good morning, {currentUser?.name?.split(' ')[0] || 'Alex'}</h1>
          </div>
          <div className="top-actions">
            {installPrompt && (
              <button className="install-button" type="button" onClick={() => void installApp()}>
                Install app
              </button>
            )}
            <button className="icon-button" aria-label="Daily briefing settings" onClick={() => { setReminderError(''); setReminderOpen(true) }}><Bell size={19} /></button>
            <button className="icon-button coach-trigger" aria-label="Open accountability coach" onClick={() => void openCoach()}><Target size={19} /></button>
            <button className="focus-button" onClick={() => setTaskModalOpen(true)}><Plus size={17} /> New focus</button>
          </div>
        </header>

        {activeNav === 'Today' && (
          <div className="content-grid">
            <section className="feed-column">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">CURATED FOR YOU</p>
                  <h2>Today’s briefing</h2>
                </div>
                <button className="text-button" onClick={() => void loadArticles(true)} disabled={feedLoading}>
                  {feedLoading ? 'Refreshing…' : 'Refresh feed'} <span>↻</span>
                </button>
              </div>
              {newsError && <p className="feed-error" role="alert">{newsError}</p>}
              {!newsError && !feedLoading && articles.length === 0 && (
                <p className="feed-empty" role="status">No recent technology news is available yet. Try refreshing the feed.</p>
              )}

              <div className="feed-tools">
                <label className="search-box">
                  <Search size={17} />
                  <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search technology news" />
                </label>
                <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter by category">
                  <option>All</option>
                  <option>Zimbabwe</option>
                  <option>Africa</option>
                  <option>Artificial Intelligence</option>
                  <option>Software Engineering</option>
                  <option>Cybersecurity</option>
                </select>
              </div>

              <div className="article-list">
                {filteredArticles.map((article) => (
                  <article className="article-card" key={article.id}>
                    <div className="article-image" style={{ background: article.image }}>
                      <span className="image-symbol" style={{ color: article.accent }}>
                        {getArticleBadge(article.category)}
                      </span>
                    </div>
                    <div className="article-copy">
                      <span className="article-category" style={{ color: article.accent }}>{article.category}</span>
                      <h3>{article.url ? <a href={article.url} target="_blank" rel="noreferrer">{article.title}</a> : article.title}</h3>
                      <p>{article.excerpt}</p>
                      <div className="article-meta"><span>{article.source}</span><span className="dot">•</span><span>{article.time}</span></div>
                      <button className="ai-open-button" type="button" onClick={() => void runAI(article, 'summary')}><Sparkles size={14} /> AI summary</button>
                    </div>
                    <button className={bookmarks.includes(article.id) ? 'bookmark active' : 'bookmark'} onClick={() => toggleBookmark(article.id)} aria-label="Bookmark article">
                      <Bookmark size={18} fill={bookmarks.includes(article.id) ? 'currentColor' : 'none'} />
                    </button>
                  </article>
                ))}
              </div>
            </section>

          <aside className="right-column">
            <section className="progress-card">
              <div className="progress-top">
                <div>
                  <p className="eyebrow">DAILY PROGRESS</p>
                  <h3>Monday momentum</h3>
                </div>
                <div
                  className="progress-ring"
                  style={{
                    background: `radial-gradient(circle closest-side, #fff 74%, transparent 75%), conic-gradient(#75439d ${dashboardStats?.task_completion_rate || 0}%, #eee6f2 0)`,
                  }}
                >
                  {dashboardStats?.task_completion_rate || 0}%
                </div>
              </div>
              <div className="metric-row">
                <div><strong>{dashboardStats?.articles_read || 0}</strong><span>Articles read</span></div>
                <div><strong>{dashboardStats?.tasks_completed || 0}</strong><span>Tasks completed</span></div>
                <div><strong>{dashboardStats?.active_goals || 0}</strong><span>Goals active</span></div>
              </div>
            </section>

            <section className="goals-card">
              <div className="card-heading">
                <div>
                  <p className="eyebrow">COMMITMENTS</p>
                  <h3>Active goals</h3>
                </div>
                <button className="small-plus" aria-label="Add goal" onClick={openGoalModal}><Plus size={17} /></button>
              </div>
              {goalsLoading ? (
                <p role="status">Loading your goals…</p>
              ) : goalLoadError && goals.length === 0 ? (
                <p className="goal-error" role="alert">
                  Could not load goals.{' '}
                  <button type="button" disabled={goalsLoading} onClick={retryGoals}>Retry</button>
                </p>
              ) : goals.length === 0 ? (
                <button className="goal-empty" type="button" onClick={openGoalModal}>
                  Set a measurable goal
                </button>
              ) : (
                <div className="goal-list">
                  {goalActionError && <p className="goal-error" role="alert">{goalActionError}</p>}
                  {goals.map((goal) => {
                    const percent = Math.round((goal.progress / goal.target) * 100)
                    return (
                      <div className="goal-row" key={goal.id}>
                        <button className="goal-main" type="button" onClick={() => void advanceGoal(goal)} disabled={goal.progress >= goal.target || goalBusyId !== null}>
                          <strong>{goal.title}</strong>
                          <span>{goal.progress} / {goal.target}{goal.deadline ? ` · due ${goal.deadline}` : ''}</span>
                          <div className="goal-bar"><i style={{ width: `${percent}%` }} /></div>
                        </button>
                        <button className="goal-delete" type="button" onClick={() => void deleteGoal(goal.id)} aria-label="Delete goal" disabled={goalBusyId !== null}><X size={13} /></button>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>

            <section className="tasks-card">
              <div className="card-heading">
                <div>
                  <p className="eyebrow">FOCUS</p>
                  <h3>Today’s priorities</h3>
                </div>
                <button className="small-plus" aria-label="Add task" onClick={() => setTaskModalOpen(true)}><Plus size={17} /></button>
              </div>
              <div className="task-list">
                {tasks.map((task) => (
                  <div className={task.done ? 'task done' : 'task'} key={task.id}>
                    <button className="task-toggle" onClick={() => toggleTask(task.id)} aria-label={task.done ? 'Mark incomplete' : 'Mark complete'}>
                    <span className="task-check">{task.done && <Check size={13} />}</span>
                    <span className="task-copy">
                      <strong>{task.title}</strong>
                      <small>{task.meta}</small>
                    </span>
                    </button>
                    <button className="task-delete" onClick={() => deleteTask(task.id)} aria-label="Delete task"><X size={14} /></button>
                  </div>
                ))}
              </div>
              <button className="reflection-link" onClick={() => setReflectionModalOpen(true)}>
                <UserRound size={16} />
                <span>Write tonight’s reflection</span>
                <span>→</span>
              </button>
              <button className="journal-link" type="button" onClick={() => setJournalOpen(true)}>
                View reflection history ({reflections.length})
              </button>
            </section>
          </aside>
        </div>
        )}

        {activeNav === 'Discover' && (
          <section className="page-view">
            <div className="page-header">
              <div><p className="eyebrow">TECHNOLOGY NEWS</p><h2>Discover</h2></div>
              <button className="focus-button" onClick={() => void loadArticles(true)} disabled={feedLoading}>
                {feedLoading ? 'Refreshing…' : 'Refresh feed'}
              </button>
            </div>
            {newsError && <p className="feed-error" role="alert">{newsError}</p>}
            {!newsError && !feedLoading && articles.length === 0 && (
              <p className="feed-empty" role="status">No recent technology news is available yet. Try refreshing the feed.</p>
            )}
            <div className="feed-tools">
              <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter by region or topic">
                <option>All</option>
                <option>Zimbabwe</option>
                <option>Africa</option>
                <option>Artificial Intelligence</option>
                <option>Software Engineering</option>
                <option>Cybersecurity</option>
              </select>
            </div>
            <div className="article-list">
              {filteredArticles.map((article) => (
                <article className="article-card" key={article.id}>
                  <div className="article-image" style={{ background: article.image }}>
                    <span className="image-symbol" style={{ color: article.accent }}>
                      {getArticleBadge(article.category)}
                    </span>
                  </div>
                  <div className="article-copy">
                    <span className="article-category" style={{ color: article.accent }}>{article.category}</span>
                    <h3>{article.url ? <a href={article.url} target="_blank" rel="noreferrer">{article.title}</a> : article.title}</h3>
                    <p>{article.excerpt}</p>
                    <button className="ai-open-button" type="button" onClick={() => void runAI(article, 'summary')}><Sparkles size={14} /> AI summary</button>
                  </div>
                  <button className={bookmarks.includes(article.id) ? 'bookmark active' : 'bookmark'} onClick={() => toggleBookmark(article.id)} aria-label="Bookmark article">
                    <Bookmark size={18} fill={bookmarks.includes(article.id) ? 'currentColor' : 'none'} />
                  </button>
                </article>
              ))}
            </div>
          </section>
        )}

        {activeNav === 'Saved' && (
          <section className="page-view">
            <div className="page-header">
              <div><p className="eyebrow">YOUR READING LIST</p><h2>Saved articles</h2></div>
              <button className="focus-button" onClick={() => setActiveNav('Discover')}><Newspaper size={16} /> Discover news</button>
            </div>
            {bookmarkError && <p className="inline-error">{bookmarkError}</p>}
            {filteredArticles.length === 0 ? (
              <div className="goal-empty-page">
                <Bookmark size={28} />
                <h3>No saved articles yet</h3>
                <p>Save an article from Discover to keep it here for later.</p>
                <button className="dialog-submit" type="button" onClick={() => setActiveNav('Discover')}>Browse articles</button>
              </div>
            ) : (
              <div className="article-list">
                {filteredArticles.map((article) => (
                  <article className="article-card" key={article.id}>
                    <div className="article-image" style={{ background: article.image }}>
                      <span className="image-symbol" style={{ color: article.accent }}>
                        {getArticleBadge(article.category)}
                      </span>
                    </div>
                    <div className="article-copy">
                      <span className="article-category" style={{ color: article.accent }}>{article.category}</span>
                      <h3>{article.url ? <a href={article.url} target="_blank" rel="noreferrer">{article.title}</a> : article.title}</h3>
                      <p>{article.excerpt}</p>
                      <div className="article-meta"><span>{article.source}</span><span className="dot">•</span><span>{article.time}</span></div>
                      <button className="ai-open-button" type="button" onClick={() => void runAI(article, 'summary')}><Sparkles size={14} /> AI summary</button>
                    </div>
                    <button className="bookmark active" onClick={() => void toggleBookmark(article.id)} aria-label="Remove saved article">
                      <Bookmark size={18} fill="currentColor" />
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {activeNav === 'Learning' && (
          <section className="page-view">
            <div className="page-header">
              <div><p className="eyebrow">KNOWLEDGE & PRACTICE</p><h2>Learning</h2></div>
              <button className="focus-button" onClick={() => void openCoach()}><Target size={16} /> Review progress</button>
            </div>
            <div className="learning-grid">
              <div className="learning-card">
                <p className="eyebrow">TODAY’S TASKS</p>
                <h3>{tasks.filter((task) => !task.done).length} priorities remaining</h3>
                <button className="goal-empty" type="button" onClick={() => setTaskModalOpen(true)}>Add a learning task</button>
              </div>
              <div className="learning-card">
                <p className="eyebrow">PRIVATE JOURNAL</p>
                <h3>{reflections.length} reflections saved</h3>
                <button className="goal-empty" type="button" onClick={() => setJournalOpen(true)}>View reflection history</button>
              </div>
            </div>
          </section>
        )}

        {activeNav === 'Grow' && (
          <section className="page-view growth-view">
            <div className="page-header">
              <div>
                <p className="eyebrow">YOUR NEXT OPPORTUNITY</p>
                <h2>Grow with PattyAI</h2>
                <p className="growth-intro">Zimbabwe and Africa first: build a skill, learn for free, then find people and challenges to practise with.</p>
              </div>
            </div>

            <section className="growth-focus-card">
              <div className="growth-focus-heading">
                <div>
                  <p className="eyebrow">CHOOSE A STARTING FOCUS</p>
                  <h3>{selectedGrowthTrack.title}</h3>
                  <p>{selectedGrowthTrack.description}</p>
                </div>
                <label className="growth-focus-select">
                  <span>Skill path</span>
                  <select
                    value={growthFocus}
                    onChange={(event) => {
                      const nextFocus = event.target.value
                      if (isGrowthFocus(nextFocus)) {
                        setGrowthFocus(nextFocus)
                        localStorage.setItem('pattyai_growth_focus', nextFocus)
                      }
                    }}
                  >
                    {growthTracks.map((track) => <option key={track.id} value={track.id}>{track.title}</option>)}
                  </select>
                </label>
              </div>
              <div className="growth-skill-list">
                {selectedGrowthTrack.skills.map((skill) => <span className="growth-skill-chip" key={skill}>{skill}</span>)}
              </div>
              <p className="growth-project"><strong>Try this:</strong> {selectedGrowthTrack.project}</p>
            </section>

            <section className="growth-section">
              <div className="growth-section-title"><GraduationCap size={19} /><h3>Learning paths and courses</h3></div>
              <p className="growth-section-intro">Start with verified free options, or check the provider for access and pricing details. These links open provider catalogs, not scheduled course listings.</p>
              <div className="growth-card-grid">
                {growthResources.filter((resource) => resource.focuses.includes(growthFocus)).map((resource) => (
                  <article className="growth-resource-card" key={resource.provider}>
                    <p className="eyebrow">{resource.provider}</p>
                    <h4>{resource.title}</h4>
                    <span className={`growth-resource-access${resource.isFree ? ' is-free' : ''}`}>{resource.access}</span>
                    <p>{resource.description}</p>
                    <a href={resource.url} target="_blank" rel="noreferrer">Browse courses <ExternalLink size={14} /></a>
                  </article>
                ))}
              </div>
            </section>

            <section className="growth-section">
              <div className="growth-section-heading">
                <div className="growth-section-title"><CalendarDays size={18} /><h3>Upcoming events and challenges</h3></div>
                <button className="text-button" type="button" onClick={() => void loadOpportunities(true)} disabled={opportunitiesLoading}>
                  {opportunitiesLoading ? 'Checking…' : 'Refresh listings ↻'}
                </button>
              </div>
              <p className="growth-section-intro">Live technology events from Meetup and open Zindi challenges. Dates are shown in your local time; confirm entry rules, prizes and eligibility on the organiser’s page.</p>
              {opportunitiesError && <p className="feed-error" role="alert">{opportunitiesError} <button type="button" onClick={() => void loadOpportunities(true)}>Try again</button></p>}
              {opportunityActionError && <p className="feed-error" role="alert">{opportunityActionError}</p>}
              {opportunitiesWarning && <p className="growth-listing-warning" role="status">{opportunitiesWarning}</p>}
              {opportunitiesLoading && opportunities.length === 0 && <p role="status">Finding upcoming events…</p>}
              {!opportunitiesLoading && !opportunitiesError && opportunities.length === 0 && (
                <p className="feed-empty" role="status">No upcoming events were found in this directory right now.</p>
              )}
              <div className="growth-card-grid">
                {opportunities.map((opportunity) => (
                  <article className="growth-resource-card live-opportunity-card" key={opportunity.id}>
                    <p className="eyebrow">{opportunity.provider} · UPCOMING</p>
                    <h4>{opportunity.title}</h4>
                    <p className="live-opportunity-meta">
                      <strong>
                        {opportunity.deadline_label
                          ? `${opportunity.deadline_label}: ${formatOpportunityDate(opportunity.start_at)}`
                          : formatOpportunityDate(opportunity.start_at)}
                      </strong>
                      <span>{opportunity.location} · {opportunity.cost}</span>
                      <span>{opportunity.provider === 'Zindi' ? 'Challenge by' : 'Hosted by'} {opportunity.organizer}</span>
                      {opportunity.eligibility && <span>{opportunity.eligibility}</span>}
                    </p>
                    {opportunity.description && <p>{opportunity.description}</p>}
                    <div className="opportunity-actions">
                      <button
                        type="button"
                        className={savedOpportunityIds.includes(opportunity.id) ? 'opportunity-save saved' : 'opportunity-save'}
                        onClick={() => void toggleSavedOpportunity(opportunity)}
                        disabled={opportunityBusyId === opportunity.id}
                      >
                        <Bookmark size={14} fill={savedOpportunityIds.includes(opportunity.id) ? 'currentColor' : 'none'} />
                        {opportunityBusyId === opportunity.id
                          ? 'Saving…'
                          : savedOpportunityIds.includes(opportunity.id) ? 'Saved' : 'Save'}
                      </button>
                      <button
                        type="button"
                        className="opportunity-goal"
                        onClick={() => void addOpportunityToGoals(opportunity)}
                        disabled={goalOpportunityId !== null || goals.some((goal) => goal.title === getOpportunityGoalTitle(opportunity))}
                      >
                        <Target size={14} />
                        {goals.some((goal) => goal.title === getOpportunityGoalTitle(opportunity))
                          ? 'In goals'
                          : goalOpportunityId === opportunity.id ? 'Adding…' : 'Make a goal'}
                      </button>
                    </div>
                    <a href={opportunity.url} target="_blank" rel="noreferrer">Event details & registration <ExternalLink size={14} /></a>
                  </article>
                ))}
              </div>
              {savedOpportunities.length > 0 && (
                <div className="saved-opportunity-section">
                  <div className="growth-section-title"><Bookmark size={16} /><h4>Saved for later</h4></div>
                  <div className="saved-opportunity-list">
                    {savedOpportunities.map((opportunity) => (
                      <article className="saved-opportunity-row" key={opportunity.id}>
                        <div>
                          <p className="eyebrow">{opportunity.provider} · SAVED</p>
                          <h5>{opportunity.title}</h5>
                          <span>{formatOpportunityDate(opportunity.start_at)} · {opportunity.location}</span>
                        </div>
                        <div className="opportunity-actions">
                          <button
                            type="button"
                            className="opportunity-goal"
                            onClick={() => void addOpportunityToGoals(opportunity)}
                            disabled={goalOpportunityId !== null || goals.some((goal) => goal.title === getOpportunityGoalTitle(opportunity))}
                          >
                            <Target size={14} />
                            {goals.some((goal) => goal.title === getOpportunityGoalTitle(opportunity)) ? 'In goals' : 'Make a goal'}
                          </button>
                          <button
                            type="button"
                            className="opportunity-save saved"
                            onClick={() => void toggleSavedOpportunity(opportunity)}
                            disabled={opportunityBusyId === opportunity.id}
                          >
                            <Bookmark size={14} fill="currentColor" />
                            {opportunityBusyId === opportunity.id ? 'Removing…' : 'Remove'}
                          </button>
                          <a href={opportunity.url} target="_blank" rel="noreferrer">Details <ExternalLink size={14} /></a>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              )}
              <h4 className="growth-directory-heading">More opportunity directories</h4>
              <p className="growth-section-intro">These directories are useful for challenges and listings that do not provide a public feed we can safely import yet.</p>
              <div className="growth-card-grid">
                {opportunityListings.map((listing) => (
                  <article className="growth-resource-card" key={listing.provider}>
                    <p className="eyebrow">{listing.provider}</p>
                    <h4>{listing.title}</h4>
                    <p>{listing.description}</p>
                    <a href={listing.url} target="_blank" rel="noreferrer">View opportunities <ExternalLink size={14} /></a>
                  </article>
                ))}
              </div>
            </section>
          </section>
        )}

        {activeNav === 'Goals' && (
          <section className="page-view">
            <div className="page-header">
              <div><p className="eyebrow">PERSONAL COMMITMENTS</p><h2>Goals</h2></div>
              <button className="focus-button" onClick={openGoalModal}><Plus size={16} /> New goal</button>
            </div>
            {goalActionError && !goalModalOpen && <p className="goal-error" role="alert">{goalActionError}</p>}
            {goalsLoading ? (
              <p role="status">Loading your goals…</p>
            ) : goals.length === 0 && goalLoadError ? (
              <div className="goal-empty-page" role="alert">
                <Target size={28} /><h3>Couldn’t load your goals</h3>
                <p>{goalLoadError}</p>
                <button className="dialog-submit" type="button" disabled={goalsLoading} onClick={retryGoals}>Try again</button>
              </div>
            ) : goals.length === 0 ? (
              <div className="goal-empty-page">
                <Target size={28} /><h3>No goals yet</h3>
                <p>Create a measurable commitment and advance it from this page.</p>
                <button className="dialog-submit" type="button" onClick={openGoalModal}>Create goal</button>
              </div>
            ) : (
              <>
                {goalLoadError && (
                  <p className="goal-error" role="alert">
                    {goalLoadError}{' '}
                    <button type="button" disabled={goalsLoading} onClick={retryGoals}>Retry</button>
                  </p>
                )}
                <div className="goal-page-grid">
                  {goals.map((goal) => {
                    const percent = Math.round((goal.progress / goal.target) * 100)
                    return (
                      <article className="goal-page-card" key={goal.id}>
                        <div className="goal-card-head">
                          <div><p className="eyebrow">ACTIVE GOAL</p><h3>{goal.title}</h3></div>
                          <button type="button" onClick={() => void deleteGoal(goal.id)} aria-label="Delete goal" disabled={goalBusyId !== null}><X size={15} /></button>
                        </div>
                        <strong className="goal-percent">{percent}%</strong>
                        <div className="goal-bar"><i style={{ width: `${percent}%` }} /></div>
                        <div className="goal-card-meta"><span>{goal.progress} of {goal.target} completed</span>{goal.deadline && <span>Due {goal.deadline}</span>}</div>
                        <button className="goal-advance" type="button" onClick={() => void advanceGoal(goal)} disabled={goal.progress >= goal.target || goalBusyId !== null}>
                          {goal.progress >= goal.target ? 'Completed' : goalBusyId === goal.id ? 'Saving…' : 'Log progress'}
                        </button>
                      </article>
                    )
                  })}
                </div>
              </>
            )}
          </section>
        )}
      </main>
      </div>
    </>
  )
}

export default App
