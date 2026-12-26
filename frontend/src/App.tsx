import { useEffect, useMemo, useRef, useState } from 'react'
import { AuthModal } from './components/AuthModal'
import { CartPanel } from './components/CartPanel'
import { CheckoutModal } from './components/CheckoutModal'
import { DemoPlaygroundView } from './components/DemoPlaygroundView'
import { DishCard } from './components/DishCard'
import { DishSkeletonGrid } from './components/DishSkeletonGrid'
import { ExploreView } from './components/ExploreView'
import { FormattedMessage } from './components/FormattedMessage'
import { GroupOrderView } from './components/GroupOrderView'
import { HelpModal } from './components/HelpModal'
import { OrderHistoryView } from './components/OrderHistoryView'
import { ProfileModal } from './components/ProfileModal'
import { RestaurantMismatchModal } from './components/RestaurantMismatchModal'
import { ToolExecutionCard } from './components/ToolExecutionCard'
import { api, ApiError, getStoredToken, setStoredToken, streamGenieChat } from './lib/api'
import type {
  ActiveView,
  Cart,
  ChatTurn,
  ConversationThread,
  Dish,
  Order,
  OrderPreview,
  Restaurant,
  RestaurantMismatchError,
  SuggestedPrompt,
  UserProfile,
} from './types'

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune', 'Bhubaneswar']

function newThread(title = 'New conversation'): ConversationThread {
  return { id: crypto.randomUUID(), title, turns: [], updatedAt: Date.now() }
}

function initials(name: string): string {
  return name
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [activeView, setActiveView] = useState<ActiveView>('chat')
  const [exploreTab, setExploreTab] = useState<'restaurants' | 'menu'>('restaurants')

  const [suggestedPrompts, setSuggestedPrompts] = useState<SuggestedPrompt[]>([])
  const [suggestionsNote, setSuggestionsNote] = useState<string>('')
  const [suggestionsLoading, setSuggestionsLoading] = useState<boolean>(false)
  const [serverWaking, setServerWaking] = useState<boolean>(false)

  const [threads, setThreads] = useState<ConversationThread[]>(() => [newThread()])
  const [activeThreadId, setActiveThreadId] = useState<string>(() => threads[0]?.id || '')
  const [composer, setComposer] = useState('')
  const [sending, setSending] = useState(false)

  const [cart, setCart] = useState<Cart | null>(null)
  const [cartUpdatedByGenie, setCartUpdatedByGenie] = useState(false)
  const [orders, setOrders] = useState<Order[]>([])
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [savedDishes, setSavedDishes] = useState<Dish[]>([])

  const [preview, setPreview] = useState<OrderPreview | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [placingOrder, setPlacingOrder] = useState(false)
  const [checkoutError, setCheckoutError] = useState<string | null>(null)

  const [mismatch, setMismatch] = useState<RestaurantMismatchError | null>(null)
  const [switchingCart, setSwitchingCart] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [mobileCartOpen, setMobileCartOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [cityMenuOpen, setCityMenuOpen] = useState(false)
  const [groupShareCode, setGroupShareCode] = useState<string | null>(() => {
    const code = new URLSearchParams(window.location.search).get('group')
    return code ? code.trim().toUpperCase() : null
  })

  // Resizable & collapsible desktop sidebar (persisted in localStorage)
  const SIDEBAR_DEFAULT = 235
  const SIDEBAR_MIN = 180
  const SIDEBAR_MAX = 340
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem('twiggy_sidebar_width'))
    return saved >= SIDEBAR_MIN && saved <= SIDEBAR_MAX ? saved : SIDEBAR_DEFAULT
  })
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(
    () => localStorage.getItem('twiggy_sidebar_collapsed') === 'true'
  )
  const [isResizing, setIsResizing] = useState(false)

  // Resizable & slideable/collapsible desktop right Cart panel (persisted in localStorage)
  const CART_DEFAULT = 300
  const CART_MIN = 250
  const CART_MAX = 460
  const [cartWidth, setCartWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem('twiggy_cart_width'))
    return saved >= CART_MIN && saved <= CART_MAX ? saved : CART_DEFAULT
  })
  const [cartCollapsed, setCartCollapsed] = useState<boolean>(
    () => localStorage.getItem('twiggy_cart_collapsed') === 'true'
  )
  const [isResizingCart, setIsResizingCart] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isResizing) return
    const handleMove = (e: MouseEvent) => {
      const clamped = Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, e.clientX))
      setSidebarWidth(clamped)
      setSidebarCollapsed(false)
    }
    const handleUp = () => {
      setIsResizing(false)
      localStorage.setItem('twiggy_sidebar_width', String(sidebarWidth))
      localStorage.setItem('twiggy_sidebar_collapsed', 'false')
    }
    document.body.style.userSelect = 'none'
    document.body.style.cursor = 'col-resize'
    window.addEventListener('mousemove', handleMove)
    window.addEventListener('mouseup', handleUp)
    return () => {
      document.body.style.userSelect = ''
      document.body.style.cursor = ''
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('mouseup', handleUp)
    }
  }, [isResizing, sidebarWidth])

  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev
      localStorage.setItem('twiggy_sidebar_collapsed', String(next))
      return next
    })
  }

  useEffect(() => {
    if (!isResizingCart) return
    const handleMove = (e: MouseEvent) => {
      const next = window.innerWidth - e.clientX
      const clamped = Math.min(CART_MAX, Math.max(CART_MIN, next))
      setCartWidth(clamped)
      setCartCollapsed(false)
    }
    const handleUp = () => {
      setIsResizingCart(false)
      localStorage.setItem('twiggy_cart_width', String(cartWidth))
      localStorage.setItem('twiggy_cart_collapsed', 'false')
    }
    document.body.style.userSelect = 'none'
    document.body.style.cursor = 'col-resize'
    window.addEventListener('mousemove', handleMove)
    window.addEventListener('mouseup', handleUp)
    return () => {
      document.body.style.userSelect = ''
      document.body.style.cursor = ''
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('mouseup', handleUp)
    }
  }, [isResizingCart, cartWidth])

  const toggleCartCollapse = () => {
    setCartCollapsed((prev) => {
      const next = !prev
      localStorage.setItem('twiggy_cart_collapsed', String(next))
      return next
    })
  }

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4000)
  }

  // Auto wake-up & keep-alive polling for Render free tier (starts immediately on site load)
  useEffect(() => {
    let cancelled = false
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    let bannerTimer: ReturnType<typeof setTimeout> | undefined
    let attempts = 0
    const MAX_WAKE_ATTEMPTS = 15 // ~60s worst-case cold start

    const wakeLoop = async () => {
      if (cancelled) return
      const ok = await api.wakeHealth(8000)
      if (cancelled) return
      if (ok) {
        if (bannerTimer) clearTimeout(bannerTimer)
        setServerWaking(false)
        attempts = 0
        return
      }
      attempts += 1
      if (attempts <= MAX_WAKE_ATTEMPTS) {
        setServerWaking(true)
        retryTimer = setTimeout(wakeLoop, 4000)
      }
    }

    // Show waking pill only if first health check takes > 1.5s (no flash on warm servers).
    bannerTimer = setTimeout(() => {
      if (!cancelled) setServerWaking(true)
    }, 1500)
    wakeLoop()

    // Keep-alive ping every 10 mins while tab is visible so Render doesn't sleep mid-demo.
    const keepAlive = setInterval(() => {
      if (document.visibilityState === 'visible') {
        api.wakeHealth(8000).catch(() => {})
      }
    }, 10 * 60 * 1000)

    return () => {
      cancelled = true
      if (retryTimer) clearTimeout(retryTimer)
      if (bannerTimer) clearTimeout(bannerTimer)
      clearInterval(keepAlive)
    }
  }, [])

  useEffect(() => {
    const token = getStoredToken()
    if (!token) {
      setAuthReady(true)
      return
    }
    api
      .me(token)
      .then(async (profile) => {
        setUser(profile)
        const [c, o] = await Promise.all([api.getCart(), api.listOrders()])
        setCart(c)
        setOrders(o)
        if (groupShareCode) setActiveView('groups')
      })
      .catch(() => setStoredToken(null))
      .finally(() => setAuthReady(true))
  }, [])

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) || threads[0],
    [threads, activeThreadId]
  )

  // Fetch dataset-validated suggestion chips whenever user's context changes (zero hardcoded chips)
  useEffect(() => {
    if (!user) return
    let active = true
    setSuggestionsLoading(true)
    api
      .getSuggestions()
      .then((res) => {
        if (!active) return
        setSuggestedPrompts(res.prompts)
        setSuggestionsNote(res.note)
      })
      .catch(() => {
        if (!active) return
        setSuggestedPrompts([])
        setSuggestionsNote('Could not load live suggestions right now.')
      })
      .finally(() => {
        if (active) setSuggestionsLoading(false)
      })
    return () => {
      active = false
    }
  }, [user?.id, user?.city, user?.diet, user?.allergens.join(',')])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [activeThread?.turns.length, sending])

  const cartQtyByDish = useMemo(() => {
    const map: Record<string, number> = {}
    for (const item of cart?.items || []) map[item.dish_id] = item.quantity
    return map
  }, [cart])

  const savedIds = useMemo(() => new Set(savedDishes.map((d) => d.id)), [savedDishes])

  const refreshCartAndOrders = async () => {
    try {
      const [c, o] = await Promise.all([api.getCart(), api.listOrders()])
      setCart(c)
      setOrders(o)
    } catch {
      // Ignore transient refresh failure
    }
  }

  const handleAuthenticated = async (token: string, profile: UserProfile) => {
    setStoredToken(token)
    setUser(profile)
    const fresh = newThread()
    setThreads([fresh])
    setActiveThreadId(fresh.id)
    setActiveView('chat')
    await refreshCartAndOrders()
  }

  const handleSignOut = () => {
    setStoredToken(null)
    setUser(null)
    setCart(null)
    setOrders([])
    setSavedDishes([])
  }

  const handleAddDish = async (dish: Dish, quantity = 1) => {
    try {
      const updated = await api.addToCart(dish.id, quantity, false)
      setCart(updated)
      setCartUpdatedByGenie(false)
      showToast(`Added ${dish.name} to cart`)
    } catch (err) {
      if (err instanceof ApiError && err.code === 'RESTAURANT_MISMATCH') {
        const d = err.details
        setMismatch({
          current_restaurant_id: String(d.current_restaurant_id || ''),
          current_restaurant_name: String(d.current_restaurant_name || 'your current restaurant'),
          new_restaurant_id: String(d.new_restaurant_id || ''),
          new_restaurant_name: String(d.new_restaurant_name || dish.restaurant_name),
          new_dish_id: dish.id,
          new_quantity: quantity,
        })
      } else {
        showToast(err instanceof ApiError ? err.message : 'Could not add dish.')
      }
    }
  }

  const handleConfirmSwitch = async () => {
    if (!mismatch) return
    setSwitchingCart(true)
    try {
      const updated = await api.addToCart(mismatch.new_dish_id, mismatch.new_quantity, true)
      setCart(updated)
      setMismatch(null)
      showToast(`Switched cart to ${mismatch.new_restaurant_name}`)
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Switch failed.')
    } finally {
      setSwitchingCart(false)
    }
  }

  const handleUpdateQty = async (dishId: string, qty: number) => {
    try {
      const updated = await api.updateCartItem(dishId, Math.max(0, qty))
      setCart(updated)
      setCartUpdatedByGenie(false)
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update cart.')
    }
  }

  const handleClearCart = async () => {
    try {
      const updated = await api.clearCart()
      setCart(updated)
      showToast('Cart cleared')
    } catch {
      showToast('Could not clear cart.')
    }
  }

  const handleOpenCheckout = async () => {
    setPreviewLoading(true)
    setCheckoutError(null)
    try {
      const pv = await api.previewOrder()
      setPreview(pv)
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not preview order.')
    } finally {
      setPreviewLoading(false)
    }
  }

  const handlePlaceOrder = async (highValueConfirmed: boolean) => {
    if (!preview) return
    setPlacingOrder(true)
    setCheckoutError(null)
    try {
      const order = await api.placeOrder(preview.confirmation_id, highValueConfirmed)
      setPreview(null)
      await refreshCartAndOrders()
      setActiveView('orders')
      showToast(`Order #${order.id} placed!`)
    } catch (err) {
      setCheckoutError(err instanceof ApiError ? err.message : 'Order placement failed.')
    } finally {
      setPlacingOrder(false)
    }
  }

  const handleAdvanceOrder = async (orderId: string) => {
    try {
      const updated = await api.advanceOrderStatus(orderId)
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)))
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Cannot advance order.')
    }
  }

  const handleCancelOrder = async (orderId: string) => {
    try {
      const updated = await api.cancelOrder(orderId)
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)))
      showToast(`Order #${orderId} cancelled`)
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Cannot cancel order.')
    }
  }

  const handleReorder = async (order: Order) => {
    try {
      for (const [i, item] of order.items.entries()) {
        await api.addToCart(item.dish_id, item.quantity, i === 0)
      }
      await refreshCartAndOrders()
      setMobileCartOpen(true)
      showToast(`Re-added items from ${order.restaurant_name}`)
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not reorder items.')
    }
  }

  const handleCityChange = async (newCity: string) => {
    setCityMenuOpen(false)
    if (!user || user.city === newCity) return
    try {
      const updated = await api.updateProfile({ city: newCity })
      setUser(updated)
      showToast(`Delivery city switched to ${newCity}`)
    } catch {
      showToast('Could not update delivery city.')
    }
  }

  const handleStartGroupFromCart = async () => {
    if (!cart?.restaurant_id) {
      setActiveView('groups')
      return
    }
    try {
      const grp = await api.createGroup(cart.restaurant_id, 'Team Order', true)
      setGroupShareCode(grp.share_code)
      setActiveView('groups')
      showToast(`Group created! Code: ${grp.share_code}`)
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not create group order.')
    }
  }

  const handleLoadGroupAndCheckout = async (shareCode: string) => {
    try {
      const loadedCart = await api.importGroupToCart(shareCode)
      setCart(loadedCart)
      setCartUpdatedByGenie(false)
      const pv = await api.previewOrder()
      setPreview(pv)
      showToast('Group basket loaded — confirm to place order!')
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not load group order.')
    }
  }

  const handleToggleSave = (dish: Dish) => {
    setSavedDishes((prev) =>
      prev.some((d) => d.id === dish.id) ? prev.filter((d) => d.id !== dish.id) : [dish, ...prev]
    )
  }

  const sendMessage = async (rawText?: string) => {
    const text = (rawText ?? composer).trim()
    if (!text || sending || !activeThread) return

    setComposer('')
    setActiveView('chat')
    setSending(true)

    const userTurnId = crypto.randomUUID()
    const assistantTurnId = crypto.randomUUID()
    const historyForApi = activeThread.turns.map((t) => ({ role: t.role, content: t.content }))
    const isFirstTurn = activeThread.turns.length === 0

    const userTurn: ChatTurn = {
      id: userTurnId,
      role: 'user',
      content: text,
    }
    const assistantTurn: ChatTurn = {
      id: assistantTurnId,
      role: 'assistant',
      content: '',
      toolTrace: [],
      recommendations: [],
      streaming: true,
    }

    setThreads((prev) =>
      prev.map((th) =>
        th.id === activeThread.id
          ? {
              ...th,
              title: isFirstTurn ? text.slice(0, 30) : th.title,
              turns: [...th.turns, userTurn, assistantTurn],
              updatedAt: Date.now(),
            }
          : th
      )
    )

    const updateAssistant = (fn: (t: ChatTurn) => ChatTurn) => {
      setThreads((prev) =>
        prev.map((th) =>
          th.id === activeThread.id
            ? {
                ...th,
                turns: th.turns.map((turn) => (turn.id === assistantTurnId ? fn(turn) : turn)),
              }
            : th
        )
      )
    }

    await streamGenieChat(text, historyForApi, {
      onToolStart: (ev) => {
        updateAssistant((t) => {
          const list = t.toolTrace || []
          // P2: Deduplicate strictly by execution_id to avoid duplicate timeline entries.
          if (ev.execution_id && list.some((s) => s.execution_id === ev.execution_id)) {
            return t
          }
          return {
            ...t,
            toolTrace: [
              ...list,
              {
                execution_id: ev.execution_id,
                tool_name: ev.tool_name,
                arguments: ev.arguments,
                status: 'running',
              },
            ],
          }
        })
      },
      onToolEnd: (ev) => {
        updateAssistant((t) => {
          const list = [...(t.toolTrace || [])]
          let matchIdx = -1
          if (ev.execution_id) {
            matchIdx = list.findIndex((s) => s.execution_id === ev.execution_id)
          }
          if (matchIdx === -1) {
            for (let i = list.length - 1; i >= 0; i--) {
              if (list[i].tool_name === ev.tool_name && list[i].status === 'running') {
                matchIdx = i
                break
              }
            }
          }
          if (matchIdx !== -1) {
            list[matchIdx] = {
              ...list[matchIdx],
              execution_id: ev.execution_id || list[matchIdx].execution_id,
              duration_ms: ev.duration_ms,
              is_error: ev.is_error,
              summary: ev.summary,
              result: ev.result,
              status: ev.is_error ? 'error' : 'completed',
            }
          }
          return { ...t, toolTrace: list }
        })
      },
      onToken: (chunk) => {
        updateAssistant((t) => ({ ...t, content: t.content + chunk }))
      },
      onDone: async (ev) => {
        updateAssistant((t) => ({
          ...t,
          content: ev.reply || t.content,
          recommendations: ev.recommendations,
          preview: ev.preview,
          order: ev.order,
          metrics: ev.metrics,
          streaming: false,
        }))
        if (ev.cart) {
          setCart(ev.cart)
          setCartUpdatedByGenie(true)
        }
        if (ev.preview) setPreview(ev.preview)
        if (ev.order) await refreshCartAndOrders()
        setSending(false)
      },
      onError: (ev) => {
        updateAssistant((t) => ({
          ...t,
          streaming: false,
          errorMessage: ev.message,
          content: t.content || ev.message,
        }))
        setSending(false)
      },
    })
  }

  const handleNewConversation = () => {
    const fresh = newThread()
    setThreads((prev) => [fresh, ...prev])
    setActiveThreadId(fresh.id)
    setActiveView('chat')
    setMobileMenuOpen(false)
  }

  const handleAskGenieAboutRestaurant = (rest: Restaurant) => {
    sendMessage(`Show me safe options matching my profile from ${rest.name}`)
  }

  const handleNavOrders = async () => {
    setActiveView('orders')
    setMobileMenuOpen(false)
    setOrdersLoading(true)
    try {
      setOrders(await api.listOrders())
    } finally {
      setOrdersLoading(false)
    }
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center text-[#5A615C] text-[14px]">
        Loading Twiggy…
      </div>
    )
  }

  if (!user) {
    if (groupShareCode) {
      return (
        <div className="min-h-screen bg-[#FAF8F3] p-5 sm:p-8 max-w-5xl mx-auto">
          <GroupOrderView
            user={null}
            initialShareCode={groupShareCode}
            onLoadCartAndCheckout={() => {}}
            onToast={showToast}
            onClearShareCode={() => {
              setGroupShareCode(null)
              window.history.replaceState({}, '', window.location.pathname)
            }}
          />
          {toast && (
            <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-[#103D2D] text-white text-[13px] font-medium px-4 py-2.5 rounded-full shadow-lg">
              {toast}
            </div>
          )}
        </div>
      )
    }
    return (
      <>
        <AuthModal onAuthenticated={handleAuthenticated} serverWaking={serverWaking} />
        {serverWaking && (
          <div
            role="status"
            className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-[#103D2D] text-white text-[12.5px] font-medium px-4 py-2 rounded-full shadow-lg flex items-center gap-2 border border-white/15"
          >
            <span className="w-3.5 h-3.5 rounded-full border-2 border-white/30 border-t-[#F47A38] animate-spin" />
            Waking up Twiggy server… (20–40s on first visit)
          </div>
        )}
      </>
    )
  }

  const activeOrderCount = orders.filter(
    (o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED'
  ).length

  /* Deep Forest Green Sidebar (resizable & collapsible on desktop) */
  const renderSidebar = (isMobile = false) => {
    const compact = !isMobile && sidebarCollapsed
    return (
      <div
        className={`relative h-full text-white flex flex-col shrink-0 overflow-hidden bg-[radial-gradient(ellipse_at_top_left,#1E5E45_0%,#133D2E_48%,#0B281E_100%)] ${
          isResizing ? '' : 'transition-[width] duration-200 ease-out'
        }`}
        style={{ width: isMobile ? 245 : compact ? 68 : sidebarWidth }}
      >
        {/* Lush layered forestry foliage (top hanging fronds + bottom monstera canopy) */}
        <svg
          viewBox="0 0 240 160"
          className="pointer-events-none absolute top-0 inset-x-0 w-full h-40 text-[#5BA37A] opacity-[0.16]"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M-12 -10C30 6 66 28 96 62C56 54 18 32 -12 -10Z" />
          <path d="M252 -8C214 14 182 40 156 76C198 62 232 34 252 -8Z" opacity="0.85" />
          <path d="M20 -12C48 16 68 48 76 86C44 68 24 34 20 -12Z" opacity="0.55" />
          <path d="M210 -6C190 22 178 52 174 88C204 66 218 32 210 -6Z" opacity="0.5" />
        </svg>
        <svg
          viewBox="0 0 240 360"
          className="pointer-events-none absolute inset-x-0 bottom-0 w-full h-[360px] text-[#4E9670] opacity-[0.20]"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M-24 360C6 270 58 205 130 155C102 242 52 315 -24 360Z" />
          <path d="M262 360C226 266 172 198 98 142C134 234 190 308 262 360Z" opacity="0.88" />
          <path d="M-8 250C26 184 74 134 122 102C94 170 46 220 -8 250Z" opacity="0.6" />
          <path d="M248 228C214 166 168 122 124 96C152 158 198 204 248 228Z" opacity="0.52" />
          <path d="M36 360C54 300 94 256 146 228C128 286 90 334 36 360Z" opacity="0.45" />
          <circle cx="42" cy="196" r="4" opacity="0.45" />
          <circle cx="198" cy="162" r="3.5" opacity="0.45" />
          <circle cx="176" cy="242" r="3" opacity="0.4" />
        </svg>
        {/* Brand header + collapse button */}
        <div
          className={`h-16 flex items-center shrink-0 ${
            compact ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="material-symbols-outlined filled text-[#F47A38] text-[26px] shrink-0">
              eco
            </span>
            {!compact && (
              <div className="leading-tight truncate">
                <p className="font-display font-bold text-[18px] text-white tracking-tight">
                  Twiggy
                </p>
                <p className="text-[11px] text-[#B7CEC2]">Food. Smarter.</p>
              </div>
            )}
          </div>
          {!isMobile && !compact && (
            <button
              type="button"
              onClick={toggleSidebarCollapse}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              className="w-7 h-7 rounded-lg hover:bg-white/12 flex items-center justify-center text-[#B7CEC2] hover:text-white cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]">left_panel_close</span>
            </button>
          )}
        </div>

        {/* Tangerine New Conversation CTA */}
        <div className={`${compact ? 'px-2.5' : 'px-4'} mt-1 mb-4`}>
          <button
            type="button"
            onClick={handleNewConversation}
            title="New Conversation"
            className="w-full h-10 rounded-xl bg-[#F47A38] hover:bg-[#E56928] text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-sm"
          >
            <span className="material-symbols-outlined text-[18px]">add</span>
            {!compact && 'New Conversation'}
          </button>
        </div>

        {/* Main Nav */}
        <nav className={`${compact ? 'px-2' : 'px-3'} space-y-1`}>
          {[
            { id: 'explore' as const, label: 'Explore Restaurants', icon: 'storefront' },
            { id: 'playground' as const, label: 'Try Genie', icon: 'science' },
            { id: 'groups' as const, label: 'Group Orders', icon: 'groups' },
            {
              id: 'saved' as const,
              label: 'Saved Dishes',
              icon: 'bookmark',
              badge: savedDishes.length || undefined,
            },
            {
              id: 'orders' as const,
              label: 'Order History',
              icon: 'receipt_long',
              badge: activeOrderCount || undefined,
            },
          ].map((item) => {
            const active = activeView === item.id
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                onClick={() => {
                  if (item.id === 'orders') handleNavOrders()
                  else {
                    setActiveView(item.id)
                    setMobileMenuOpen(false)
                  }
                }}
                className={`relative w-full ${
                  compact ? 'justify-center px-2' : 'justify-between px-3'
                } py-2.5 rounded-xl text-[13px] font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-white/14 text-white'
                    : 'text-[#DCE9E2] hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <span className="material-symbols-outlined text-[19px] shrink-0">
                    {item.icon}
                  </span>
                  {!compact && <span className="truncate">{item.label}</span>}
                </span>
                {item.badge !== undefined && !compact && (
                  <span className="text-[11px] font-semibold bg-[#F47A38] text-white px-1.5 py-0.5 rounded-full tabular-nums">
                    {item.badge}
                  </span>
                )}
                {item.badge !== undefined && compact && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#F47A38]" />
                )}
              </button>
            )
          })}
          <button
            type="button"
            title="Help & Support"
            onClick={() => {
              setHelpOpen(true)
              setMobileMenuOpen(false)
            }}
            className={`w-full ${
              compact ? 'justify-center px-2' : 'px-3'
            } py-2.5 rounded-xl text-[13px] font-medium flex items-center gap-2.5 text-[#DCE9E2] hover:bg-white/8 hover:text-white transition-colors cursor-pointer`}
          >
            <span className="material-symbols-outlined text-[19px] shrink-0">help</span>
            {!compact && <span className="truncate">Help & Support</span>}
          </button>
        </nav>

        {/* Recent conversations */}
        {!compact && (threads.length > 1 || (threads[0] && threads[0].turns.length > 0)) ? (
          <div className="px-4 mt-5 flex-1 overflow-y-auto">
            <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[#95B5A5] mb-2">
              Recent
            </p>
            <div className="space-y-1">
              {threads.slice(0, 5).map((th) => {
                const active = activeView === 'chat' && th.id === activeThread?.id
                return (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => {
                      setActiveThreadId(th.id)
                      setActiveView('chat')
                      setMobileMenuOpen(false)
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[12px] truncate transition-colors cursor-pointer ${
                      active
                        ? 'bg-white/14 text-white font-medium'
                        : 'text-[#C2D6CC] hover:bg-white/8'
                    }`}
                  >
                    {th.title}
                  </button>
                )
              })}
            </div>
          </div>
        ) : (
          <div className="flex-1" />
        )}

        {/* Lush Full-Bleed Forestry Delivery Card (properly scaled, balanced, zero tiny box) */}
        {!compact && (
          <div className="relative z-10 mx-3 mb-3 rounded-2xl bg-[#1D4E3B] border border-white/12 overflow-hidden shadow-md">
            <div className="relative w-full aspect-[4/3] overflow-hidden bg-[#1D4E3B]">
              <img
                src="/images/scooter-forest.jpg"
                alt="Fast Twiggy delivery"
                className="w-full h-full object-cover object-[50%_54%] scale-[1.08]"
                onError={(e) => {
                  ;(e.currentTarget as HTMLImageElement).style.display = 'none'
                }}
              />
              {/* Soft bottom fade blending illustration naturally into caption */}
              <div
                className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#163F30] via-[#163F30]/80 to-transparent"
                aria-hidden="true"
              />
              <p className="absolute inset-x-0 bottom-2 text-center font-display font-bold text-[12.5px] leading-tight text-white drop-shadow-xs">
                Your food. Our priority. <span className="text-[#F47A38]">♥</span>
              </p>
            </div>
          </div>
        )}

        {/* Footer User Profile + expand button when collapsed */}
        <div className="p-3 border-t border-white/12 shrink-0 space-y-2">
          {!isMobile && compact && (
            <button
              type="button"
              onClick={toggleSidebarCollapse}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="w-full h-8 rounded-lg hover:bg-white/12 flex items-center justify-center text-[#B7CEC2] hover:text-white cursor-pointer"
            >
              <span className="material-symbols-outlined text-[19px]">left_panel_open</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            title="Edit dietary preferences & allergens"
            className={`w-full py-1.5 rounded-xl hover:bg-white/8 flex items-center gap-2.5 transition-colors cursor-pointer text-left ${
              compact ? 'justify-center px-0' : 'px-2'
            }`}
          >
            <div className="w-9 h-9 rounded-full bg-[#E7F0EC] text-[#133D2E] text-[12px] font-bold flex items-center justify-center shrink-0">
              {initials(user.full_name)}
            </div>
            {!compact && (
              <>
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px] font-semibold text-white truncate">
                    {user.full_name}
                  </p>
                  <p className="text-[11px] text-[#B7CEC2] truncate capitalize">
                    {user.diet}
                    {user.allergens.length > 0 ? ` • No ${user.allergens.join(', ')}` : ' • Foodie'}
                  </p>
                </div>
                <span className="material-symbols-outlined text-[#B7CEC2] text-[18px]">
                  swap_horiz
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    )
  }

  const hasChatTurns = Boolean(activeThread && activeThread.turns.length > 0)

  return (
    <div className="h-screen w-full flex overflow-hidden bg-[#FAF9F6]">
      {/* Desktop Left Sidebar + Drag-to-Resize Handle */}
      <div className="hidden md:flex shrink-0 relative group">
        {renderSidebar(false)}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          title="Drag to resize sidebar (double-click to reset)"
          onMouseDown={() => setIsResizing(true)}
          onDoubleClick={() => {
            setSidebarCollapsed(false)
            setSidebarWidth(SIDEBAR_DEFAULT)
            localStorage.setItem('twiggy_sidebar_width', String(SIDEBAR_DEFAULT))
            localStorage.setItem('twiggy_sidebar_collapsed', 'false')
          }}
          className={`w-1.5 cursor-col-resize absolute top-0 right-0 h-full z-20 transition-colors ${
            isResizing ? 'bg-[#F47A38]/80' : 'hover:bg-[#F47A38]/55'
          }`}
        />
      </div>

      {/* Mobile Left Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 md:hidden flex">
          <div className="relative z-10 h-full">{renderSidebar(true)}</div>
          <div className="flex-1 bg-[#202522]/40" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Center Main Pane */}
      <div className="flex-1 flex flex-col min-w-0 h-full bg-[#FAF9F6]">
        {/* Top Bar */}
        <header className="h-16 px-4 sm:px-7 border-b border-[#E8E6DF]/80 flex items-center justify-between gap-3 shrink-0 bg-[#FAF9F6]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-1.5 rounded-lg hover:bg-[#F2F0E9]"
              aria-label="Open navigation menu"
            >
              <span className="material-symbols-outlined">menu</span>
            </button>

            <div className="flex items-center gap-2 shrink-0">
              <span className="material-symbols-outlined filled text-[#202522] text-[19px]">
                auto_awesome
              </span>
              <span className="font-display font-bold text-[16px] text-[#202522]">Genie</span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-[#E7F0EC] text-[#113A2B] px-2.5 py-0.5 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-[#1F7A4D]" />
                AI Assistant
              </span>
            </div>

            <div className="hidden sm:block h-5 w-px bg-[#EAE7DF]" />

            {/* Clickable Modern Location Dropdown */}
            <div className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => setCityMenuOpen((o) => !o)}
                className="flex items-center gap-1.5 bg-white border border-[#EAE7DF] hover:border-[#174D3A]/45 rounded-full pl-2.5 pr-2 py-1.5 text-[12.5px] transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[#174D3A] text-[16px] shrink-0">
                  location_on
                </span>
                <span className="text-[#777D78] shrink-0">Deliver to</span>
                <span className="font-semibold text-[#202722] truncate">{user.city}</span>
                <span className="material-symbols-outlined text-[#777D78] text-[16px]">
                  expand_more
                </span>
              </button>

              {cityMenuOpen && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setCityMenuOpen(false)} />
                  <div className="absolute left-0 top-full mt-1.5 z-30 w-44 bg-white border border-[#EAE7DF] rounded-xl shadow-lg py-1 animate-rise">
                    {CITIES.map((c) => {
                      const active = c === user.city
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => handleCityChange(c)}
                          className={`w-full px-3 py-2 text-left text-[13px] flex items-center justify-between cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#E7F0EC] text-[#103D2D] font-semibold'
                              : 'text-[#202722] hover:bg-[#F3EFE6]'
                          }`}
                        >
                          <span>{c}</span>
                          {active && (
                            <span className="material-symbols-outlined text-[15px] text-[#174D3A]">
                              check
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleNavOrders}
              aria-label="Order notifications"
              className="relative w-9 h-9 rounded-full bg-white border border-[#E8E6DF] flex items-center justify-center hover:bg-[#F2F0E9] cursor-pointer"
            >
              <span className="material-symbols-outlined text-[19px] text-[#202522]">
                notifications
              </span>
              {activeOrderCount > 0 && (
                <span className="absolute top-1.5 right-2 w-2 h-2 rounded-full bg-[#F47A38]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setMobileCartOpen(true)}
              aria-label="Open cart"
              className="lg:hidden relative w-9 h-9 rounded-full bg-white border border-[#E8E6DF] flex items-center justify-center"
            >
              <span className="material-symbols-outlined text-[19px] text-[#202522]">
                shopping_bag
              </span>
              {(cart?.item_count || 0) > 0 && (
                <span className="absolute -top-1 -right-1 min-w-4.5 h-4.5 px-1 rounded-full bg-[#174D3A] text-white text-[10.5px] font-bold flex items-center justify-center tabular-nums">
                  {cart?.item_count}
                </span>
              )}
            </button>
            {cartCollapsed && (
              <button
                type="button"
                onClick={toggleCartCollapse}
                title="Open cart panel"
                aria-label="Open cart panel"
                className="hidden lg:inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-white border border-[#EAE7DF] hover:border-[#174D3A] text-[12.5px] font-semibold text-[#174D3A] cursor-pointer transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]">shopping_cart</span>
                <span>Cart</span>
                {(cart?.item_count || 0) > 0 && (
                  <span className="min-w-4.5 h-4.5 px-1 rounded-full bg-[#F47A38] text-white text-[10.5px] font-bold flex items-center justify-center tabular-nums">
                    {cart?.item_count}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              title={`Edit preferences (${user.full_name})`}
              className="hidden sm:flex w-9 h-9 rounded-full bg-[#133D2E] hover:bg-[#174D3A] text-white text-[11.5px] font-bold items-center justify-center cursor-pointer transition-colors"
            >
              {initials(user.full_name)}
            </button>
          </div>
        </header>

        {/* Scrollable main content */}
        <main className="flex-1 overflow-y-auto px-5 sm:px-9 py-6">
          <div className="max-w-5xl mx-auto h-full">
            {activeView === 'explore' ? (
              <ExploreView
                city={user.city}
                userAllergens={user.allergens}
                cartQtyByDish={cartQtyByDish}
                savedIds={savedIds}
                initialTab={exploreTab}
                onAddDish={(d) => handleAddDish(d, 1)}
                onUpdateQty={handleUpdateQty}
                onToggleSave={handleToggleSave}
                onAskGenieAboutRestaurant={handleAskGenieAboutRestaurant}
                onAskGeniePrompt={(prompt) => sendMessage(prompt)}
              />
            ) : activeView === 'playground' ? (
              <DemoPlaygroundView
                city={user.city}
                diet={user.diet}
                allergens={user.allergens}
                onLaunchPrompt={(prompt) => sendMessage(prompt)}
                onExploreMenu={() => {
                  setExploreTab('menu')
                  setActiveView('explore')
                }}
              />
            ) : activeView === 'groups' ? (
              <GroupOrderView
                user={user}
                initialShareCode={groupShareCode}
                onLoadCartAndCheckout={handleLoadGroupAndCheckout}
                onToast={showToast}
                onClearShareCode={() => {
                  setGroupShareCode(null)
                  if (window.location.search.includes('group=')) {
                    window.history.replaceState({}, '', window.location.pathname)
                  }
                }}
              />
            ) : activeView === 'orders' ? (
              <OrderHistoryView
                orders={orders}
                loading={ordersLoading}
                onAdvance={handleAdvanceOrder}
                onCancel={handleCancelOrder}
                onReorder={handleReorder}
              />
            ) : activeView === 'saved' ? (
              <div className="space-y-5">
                <h1 className="font-display font-bold text-[22px] text-[#202522]">Saved dishes</h1>
                {savedDishes.length === 0 ? (
                  <div className="bg-white border border-[#E8E6DF] rounded-2xl p-10 text-center text-[13.5px] text-[#777D78]">
                    Bookmark dishes from Genie or Explore Restaurants to keep them handy.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {savedDishes.map((dish) => (
                      <DishCard
                        key={dish.id}
                        dish={dish}
                        quantityInCart={cartQtyByDish[dish.id] || 0}
                        isSaved
                        userAllergens={user.allergens}
                        onAdd={(d) => handleAddDish(d, 1)}
                        onUpdateQty={handleUpdateQty}
                        onToggleSave={handleToggleSave}
                      />
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-5 pb-4">
                {/* Welcome Hero — cohesive, centered, balanced proportions (ONLY in empty state) */}
                {!hasChatTurns && (
                  <section className="min-h-[calc(100vh-13rem)] flex flex-col justify-center py-4">
                    <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-8 lg:gap-12">
                      <div className="flex-1 max-w-xl text-center sm:text-left">
                        <h1 className="font-display font-bold text-[40px] sm:text-[48px] lg:text-[54px] text-[#103D2D] tracking-tight leading-[1.06]">
                          What are you
                          <br />
                          <span className="font-accent italic font-semibold text-[#F47A38] relative inline-block pr-2">
                            craving
                            <svg
                              viewBox="0 0 120 12"
                              className="w-full h-2.5 -mt-1 text-[#F47A38]/85"
                              fill="none"
                              aria-hidden="true"
                            >
                              <path
                                d="M2 9C32 3 82 2 118 6"
                                stroke="currentColor"
                                strokeWidth="3.2"
                                strokeLinecap="round"
                              />
                            </svg>
                          </span>{' '}
                          today?
                        </h1>
                        <p className="text-[15.5px] sm:text-[16.5px] text-[#777D78] mt-4 leading-relaxed max-w-md mx-auto sm:mx-0">
                          Tell Genie what you love. We&apos;ll find the perfect meal.
                        </p>
                      </div>

                      {/* Seamless natural placement — ambient glow + grounded oval shadow, NO pasted circle */}
                      <div className="relative shrink-0 flex flex-col items-center justify-end w-[265px] h-[275px] sm:w-[300px] sm:h-[310px] lg:w-[335px] lg:h-[345px]">
                        <div
                          className="pointer-events-none absolute inset-0 rounded-full blur-2xl opacity-75"
                          style={{
                            background:
                              'radial-gradient(circle at 50% 52%, rgba(231,240,236,0.95) 0%, rgba(243,239,230,0.6) 46%, rgba(250,248,243,0) 74%)',
                          }}
                          aria-hidden="true"
                        />
                        <svg
                          viewBox="0 0 180 180"
                          className="pointer-events-none absolute -top-2 -right-4 w-36 h-36 text-[#26834A]/14"
                          fill="currentColor"
                          aria-hidden="true"
                        >
                          <path d="M168 18C122 30 88 64 74 114C122 102 156 68 168 18Z" />
                          <path d="M132 10C96 28 72 60 66 98C104 86 128 54 132 10Z" opacity="0.55" />
                        </svg>
                        <img
                          src="/images/genie-mascot-3d.png"
                          alt="Twiggy Genie 3D chef mascot"
                          className="relative z-10 w-[250px] h-[265px] sm:w-[280px] sm:h-[295px] lg:w-[310px] lg:h-[325px] object-contain transition-transform duration-500 hover:-translate-y-1.5"
                        />
                        {/* Soft grounded floor shadow anchoring the robot naturally */}
                        <div
                          className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 w-36 h-5 rounded-full blur-md opacity-25 bg-[#103D2D]"
                          aria-hidden="true"
                        />
                      </div>
                    </div>

                    {/* Dataset-aware suggestion cards + discoverable Explore Menu / Try Genie links */}
                    <div className="mt-9 space-y-4">
                      {suggestionsLoading ? (
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                          {[0, 1, 2, 3, 4].map((i) => (
                            <div
                              key={i}
                              className="h-[76px] rounded-2xl bg-[#F3EFE6] animate-pulse border border-[#EAE7DF]"
                            />
                          ))}
                        </div>
                      ) : suggestedPrompts.length > 0 ? (
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                          {suggestedPrompts.map((chip) => (
                            <button
                              key={`${chip.type}-${chip.label}`}
                              type="button"
                              disabled={sending}
                              onClick={() => sendMessage(chip.prompt)}
                              className="group h-full min-h-[76px] p-3.5 rounded-2xl bg-[#FBF9F4] hover:bg-white border border-[#EAE7DF] hover:border-[#174D3A]/45 hover:shadow-sm transition-all cursor-pointer disabled:opacity-60 flex flex-col items-start justify-between gap-2 text-left"
                            >
                              <span
                                className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-105"
                                style={{ backgroundColor: chip.bg }}
                              >
                                <span
                                  className="material-symbols-outlined filled text-[17px]"
                                  style={{ color: chip.color }}
                                >
                                  {chip.icon}
                                </span>
                              </span>
                              <span className="text-[12.5px] font-semibold text-[#202722] leading-snug">
                                {chip.label}
                              </span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="bg-white border border-[#EAE7DF] rounded-2xl px-4 py-3 text-[13px] text-[#5A615C]">
                          {suggestionsNote ||
                            `No open dishes match your profile in ${user.city} yet.`}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <p className="text-[12px] text-[#777D78] inline-flex items-center gap-1.5">
                          <span className="material-symbols-outlined text-[15px] text-[#174D3A]">
                            verified
                          </span>
                          {suggestionsNote ||
                            'Genie searches only currently available restaurant menus.'}
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setExploreTab('menu')
                              setActiveView('explore')
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#EAE7DF] hover:border-[#174D3A] text-[12px] font-semibold text-[#174D3A] cursor-pointer transition-colors"
                          >
                            <span className="material-symbols-outlined text-[15px]">
                              restaurant_menu
                            </span>
                            Explore Menu
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveView('playground')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FFF0E6] border border-[#F47A38]/25 hover:border-[#F47A38] text-[12px] font-semibold text-[#B54B14] cursor-pointer transition-colors"
                          >
                            <span className="material-symbols-outlined text-[15px]">science</span>
                            Try Genie
                          </button>
                        </div>
                      </div>
                    </div>
                  </section>
                )}

                {/* Real Dynamic Conversation Turns */}
                {activeThread?.turns.map((turn) =>
                  turn.role === 'user' ? (
                    <div key={turn.id} className="flex items-center justify-end gap-2.5 animate-rise">
                      <div className="bg-[#DCECE3] text-[#113A2B] px-4 py-2.5 rounded-2xl rounded-br-md text-[13.5px] font-medium max-w-xl shadow-xs">
                        {turn.content}
                      </div>
                      <div className="w-8 h-8 rounded-full bg-[#133D2E] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                        {initials(user.full_name)}
                      </div>
                    </div>
                  ) : (
                    <div key={turn.id} className="space-y-3.5 animate-rise">
                      <div className="flex items-start gap-2.5">
                        <div className="w-9 h-9 rounded-full bg-[#E7F0EC] border border-[#EAE7DF] overflow-hidden flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                          <img
                            src="/images/genie-mascot-3d.png"
                            alt="Genie"
                            className="w-8 h-8 object-contain"
                          />
                        </div>

                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="inline-block max-w-2xl bg-white border border-[#E8E6DF] rounded-2xl rounded-tl-md px-4 py-3 shadow-xs">
                            {turn.content ? (
                              <FormattedMessage text={turn.content} />
                            ) : turn.streaming ? (
                              <div className="flex items-center gap-2 text-[13.5px] text-[#202722]">
                                <span>On it! I&apos;ll find delicious options that match your preferences.</span>
                                <span className="inline-flex items-center gap-1 shrink-0">
                                  <span className="w-1.5 h-1.5 rounded-full bg-[#174D3A] typing-dot" />
                                  <span className="w-1.5 h-1.5 rounded-full bg-[#174D3A] typing-dot" />
                                  <span className="w-1.5 h-1.5 rounded-full bg-[#174D3A] typing-dot" />
                                </span>
                              </div>
                            ) : null}
                          </div>

                          {/* Expandable human-friendly MCP Activity Timeline */}
                          {turn.toolTrace && turn.toolTrace.length > 0 && (
                            <div className="max-w-2xl">
                              <ToolExecutionCard
                                steps={turn.toolTrace}
                                streaming={Boolean(turn.streaming)}
                              />
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Skeleton loaders while Genie actively runs discovery tools */}
                      {turn.streaming &&
                        turn.toolTrace &&
                        turn.toolTrace.some((s) => s.status === 'running') &&
                        (!turn.recommendations || turn.recommendations.length === 0) && (
                          <DishSkeletonGrid count={3} />
                        )}

                      {/* Dynamic Recommendation Cards — ONLY rendered after backend returns real data */}
                      {turn.recommendations && turn.recommendations.length > 0 && (
                        <div className="space-y-3 pt-1 pl-0 sm:pl-11">
                          <div>
                            <h3 className="font-display font-bold text-[16px] text-[#202722] flex items-center gap-1.5">
                              <span className="material-symbols-outlined text-[#174D3A] text-[19px]">
                                restaurant_menu
                              </span>
                              Found {turn.recommendations.length} delicious option
                              {turn.recommendations.length === 1 ? '' : 's'} for you
                            </h3>
                            <p className="text-[12px] text-[#777D78] mt-0.5">
                              Matched to your preferences, budget and delivery location.
                            </p>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                            {turn.recommendations.map((dish, idx) => (
                              <DishCard
                                key={dish.id}
                                dish={dish}
                                variantIndex={idx}
                                quantityInCart={cartQtyByDish[dish.id] || 0}
                                isSaved={savedIds.has(dish.id)}
                                userAllergens={user.allergens}
                                onAdd={(d) => handleAddDish(d, 1)}
                                onUpdateQty={handleUpdateQty}
                                onToggleSave={handleToggleSave}
                              />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                )}
                <div ref={endRef} />
              </div>
            )}
          </div>
        </main>

        {/* Premium Fixed Bottom Composer */}
        <footer className="px-5 sm:px-9 py-4 mb-14 md:mb-0 bg-[#FAF8F3] border-t border-[#EAE7DF]/70 shrink-0">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              sendMessage()
            }}
            className="max-w-5xl mx-auto bg-white border border-[#EAE7DF] rounded-2xl shadow-[0_6px_24px_rgba(16,61,45,0.06)] flex items-center gap-2.5 pl-4 pr-2 py-2 transition-all focus-within:border-[#174D3A] focus-within:shadow-[0_8px_28px_rgba(16,61,45,0.10)]"
          >
            <button
              type="button"
              disabled
              title="Image upload coming soon"
              aria-label="Attach"
              className="text-[#777D78] opacity-60 cursor-not-allowed shrink-0"
            >
              <span className="material-symbols-outlined text-[20px]">attach_file</span>
            </button>
            <input
              value={composer}
              onChange={(e) => setComposer(e.target.value)}
              disabled={sending}
              placeholder="Tell Genie what you're craving..."
              className="flex-1 py-2 text-[14.5px] text-[#202722] placeholder:text-[#777D78] bg-transparent focus:outline-none"
            />
            <button
              type="button"
              disabled={sending || suggestedPrompts.length === 0}
              onClick={() => {
                if (suggestedPrompts[0]) sendMessage(suggestedPrompts[0].prompt)
              }}
              title="Try a live catalog suggestion"
              aria-label="Suggested prompt"
              className="hidden sm:flex w-9 h-9 rounded-xl hover:bg-[#F3EFE6] items-center justify-center text-[#174D3A] cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
            >
              <span className="material-symbols-outlined text-[20px]">auto_awesome</span>
            </button>
            <button
              type="submit"
              disabled={!composer.trim() || sending}
              aria-label="Send message"
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-all shrink-0 ${
                composer.trim() && !sending
                  ? 'bg-[#174D3A] text-white hover:bg-[#103D2D] shadow-sm cursor-pointer'
                  : 'bg-[#E7F0EC] text-[#777D78] cursor-not-allowed'
              }`}
            >
              <span className="material-symbols-outlined text-[20px]">
                {sending ? 'hourglass_top' : 'arrow_upward'}
              </span>
            </button>
          </form>
        </footer>
      </div>

      {/* Desktop Right Persistent Cart — drag left edge to resize or slide closed */}
      <div
        className={`hidden lg:flex shrink-0 h-full relative overflow-hidden ${
          isResizingCart ? '' : 'transition-[width] duration-200 ease-out'
        }`}
        style={{ width: cartCollapsed ? 0 : cartWidth }}
      >
        {!cartCollapsed && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize cart panel"
            title="Drag to resize cart (double-click to reset)"
            onMouseDown={() => setIsResizingCart(true)}
            onDoubleClick={() => {
              setCartCollapsed(false)
              setCartWidth(CART_DEFAULT)
              localStorage.setItem('twiggy_cart_width', String(CART_DEFAULT))
              localStorage.setItem('twiggy_cart_collapsed', 'false')
            }}
            className={`w-1.5 cursor-col-resize absolute top-0 left-0 h-full z-20 transition-colors ${
              isResizingCart ? 'bg-[#F47A38]/80' : 'hover:bg-[#F47A38]/55'
            }`}
          />
        )}
        <div className="h-full w-full shrink-0" style={{ minWidth: cartCollapsed ? 0 : CART_MIN }}>
          <CartPanel
            cart={cart}
            updatedByGenie={cartUpdatedByGenie}
            loading={previewLoading}
            onUpdateQty={handleUpdateQty}
            onClear={handleClearCart}
            onCheckout={handleOpenCheckout}
            onStartGroup={handleStartGroupFromCart}
            onCollapseDesktop={toggleCartCollapse}
          />
        </div>
      </div>

      {/* Mobile Cart Drawer */}
      {mobileCartOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex justify-end">
          <div className="flex-1 bg-[#202522]/40" onClick={() => setMobileCartOpen(false)} />
          <div className="relative z-10 w-[325px] max-w-[90vw] h-full">
            <CartPanel
              cart={cart}
              updatedByGenie={cartUpdatedByGenie}
              loading={previewLoading}
              onUpdateQty={handleUpdateQty}
              onClear={handleClearCart}
              onCheckout={() => {
                setMobileCartOpen(false)
                handleOpenCheckout()
              }}
              onStartGroup={() => {
                setMobileCartOpen(false)
                handleStartGroupFromCart()
              }}
              onCloseMobile={() => setMobileCartOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar (< md) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white border-t border-[#EAE7DF] flex items-center justify-around px-2"
      >
        {[
          { id: 'chat' as const, label: 'Genie', icon: 'auto_awesome' },
          { id: 'explore' as const, label: 'Explore', icon: 'storefront' },
          { id: 'saved' as const, label: 'Saved', icon: 'bookmark' },
          { id: 'orders' as const, label: 'Orders', icon: 'receipt_long' },
        ].map((item) => {
          const active = activeView === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => (item.id === 'orders' ? handleNavOrders() : setActiveView(item.id))}
              className={`flex flex-col items-center gap-0.5 text-[10.5px] font-medium px-3 py-1 cursor-pointer ${
                active ? 'text-[#174D3A]' : 'text-[#777D78]'
              }`}
            >
              <span className={`material-symbols-outlined text-[20px] ${active ? 'filled' : ''}`}>
                {item.icon}
              </span>
              {item.label}
            </button>
          )
        })}
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className="relative flex flex-col items-center gap-0.5 text-[10.5px] font-medium px-3 py-1 text-[#777D78] cursor-pointer"
        >
          <span className="material-symbols-outlined text-[20px]">shopping_bag</span>
          Cart
          {(cart?.item_count || 0) > 0 && (
            <span className="absolute top-0.5 right-2 min-w-4 h-4 px-1 rounded-full bg-[#F47A38] text-white text-[9.5px] font-bold flex items-center justify-center">
              {cart?.item_count}
            </span>
          )}
        </button>
      </nav>

      {/* Help & Support Modal */}
      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}

      {/* Live Preferences & Allergens Editor */}
      {profileOpen && (
        <ProfileModal
          user={user}
          onSaved={(updated) => {
            setUser(updated)
            showToast('Preferences saved — Genie updated!')
          }}
          onSignOut={handleSignOut}
          onClose={() => setProfileOpen(false)}
        />
      )}

      {/* Checkout Modal */}
      {preview && (
        <CheckoutModal
          preview={preview}
          submitting={placingOrder}
          error={checkoutError}
          onConfirm={handlePlaceOrder}
          onClose={() => {
            setPreview(null)
            setCheckoutError(null)
          }}
        />
      )}

      {/* Smart Restaurant Switch Modal */}
      {mismatch && (
        <RestaurantMismatchModal
          mismatch={mismatch}
          loading={switchingCart}
          onConfirmSwitch={handleConfirmSwitch}
          onCancel={() => setMismatch(null)}
        />
      )}

      {/* Server wake-up pill (only visible while Render free tier cold-starts) */}
      {serverWaking && (
        <div
          role="status"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-[#103D2D] text-white text-[12.5px] font-medium px-4 py-2 rounded-full shadow-lg flex items-center gap-2 border border-white/15"
        >
          <span className="w-3.5 h-3.5 rounded-full border-2 border-white/30 border-t-[#F47A38] animate-spin" />
          Waking up Twiggy server… (20–40s on first visit)
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-[#133D2E] text-white text-[13px] font-medium px-4 py-2.5 rounded-full shadow-lg animate-rise">
          {toast}
        </div>
      )}
    </div>
  )
}
