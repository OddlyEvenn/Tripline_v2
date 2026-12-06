import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { aiApi } from '../api/axios'
import { useAuth } from '../context/AuthContext'
import toast from 'react-hot-toast'
import {
    Sparkles, Send, ArrowRight, Armchair, Clock,
    Users, Calendar, MapPin, Loader2, Lock
} from 'lucide-react'

export const PENDING_BOOKING_KEY = 'tripline_pending_booking'

const QUICK_PROMPTS = [
    'Cheapest flight Mumbai to Delhi tomorrow, window seat',
    'Fastest flight Ahmedabad to Bengaluru Friday, aisle seat',
    'Balanced trip Mumbai to Kolkata for 2 people, window seat'
]

function formatTime(dt) {
    if (!dt) return '--:--'
    const d = new Date(dt)
    return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })
}

function formatDuration(mins) {
    const h = Math.floor(mins / 60)
    const m = mins % 60
    return `${h}h ${m}m`
}

export default function AiTripPlanner() {
    const navigate = useNavigate()
    const { isAuthenticated } = useAuth()
    const [prompt, setPrompt] = useState('')
    const [loading, setLoading] = useState(false)
    const [result, setResult] = useState(null)
    const [error, setError] = useState('')

    const handlePlan = async (customPrompt) => {
        const text = (typeof customPrompt === 'string' ? customPrompt : prompt).trim()
        if (text.length < 3) {
            toast.error('Tell Tripline AI where and when you want to travel')
            return
        }
        if (typeof customPrompt === 'string') setPrompt(customPrompt)

        setLoading(true)
        setError('')
        try {
            const res = await aiApi.planTrip(text)
            setResult(res.data)
            if (!res.data?.routes?.length) {
                setError(res.data?.summary || 'No routes found for that request.')
            }
        } catch (err) {
            const msg = err.response?.data?.error || 'Could not plan your trip right now. Try e.g. "Mumbai to Delhi tomorrow, window seat".'
            setError(msg)
            setResult(null)
        } finally {
            setLoading(false)
        }
    }

    const handleBookRecommended = (route) => {
        const bookingState = {
            route,
            recommendedSeats: route.recommendedSeats || {},
            passengerCount: result?.parsedIntent?.passengers || 1,
            seatPreference: result?.parsedIntent?.seatPreference || 'ANY'
        }

        // Persist across login redirect if user is not yet signed in
        sessionStorage.setItem(PENDING_BOOKING_KEY, JSON.stringify(bookingState))

        if (isAuthenticated) {
            navigate('/booking', { state: bookingState })
        } else {
            toast('Sign in to lock your recommended seats & pay', { icon: '🔐' })
            navigate('/login', {
                state: {
                    redirectTo: '/booking',
                    bookingState
                }
            })
        }
    }

    const handleSeeAllResults = () => {
        if (!result?.parsedIntent) return
        const { originCity, destinationCity, travelDate, optimizationMode } = result.parsedIntent
        navigate(
            `/search?from=${encodeURIComponent(originCity)}&to=${encodeURIComponent(destinationCity)}&date=${encodeURIComponent(travelDate)}&mode=${encodeURIComponent(optimizationMode)}`
        )
    }

    return (
        <div className="glass-card p-6 sm:p-7 shadow-2xl border border-primary-500/20 bg-white/85 dark:bg-dark-800/85 backdrop-blur-xl rounded-3xl">
            {/* Header */}
            <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-primary-500/30">
                        <Sparkles className="w-4 h-4 text-white" />
                    </div>
                    <div>
                        <h3 className="text-base font-extrabold text-gray-900 dark:text-white leading-tight">
                            Tripline AI Concierge
                        </h3>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400">
                            Describe your trip in plain English — no login needed
                        </p>
                    </div>
                </div>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                    Auto-Seat AI
                </span>
            </div>

            {/* Prompt Input */}
            <form
                onSubmit={(e) => {
                    e.preventDefault()
                    handlePlan()
                }}
                className="mb-3"
            >
                <div className="flex items-center gap-2.5 rounded-2xl bg-gray-50 dark:bg-dark-900/70 border border-gray-200 dark:border-white/10 px-4 py-2.5 focus-within:border-primary-500 focus-within:ring-2 focus-within:ring-primary-500/20 transition-all">
                    <textarea
                        rows={2}
                        value={prompt}
                        onChange={(e) => setPrompt(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault()
                                handlePlan()
                            }
                        }}
                        placeholder='e.g. "Cheapest flight from Mumbai to Delhi tomorrow, window seat for 2 people"'
                        className="flex-1 bg-transparent text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none resize-none leading-relaxed"
                    />
                    <button
                        type="submit"
                        disabled={loading}
                        aria-label="Plan trip with AI"
                        className="shrink-0 w-10 h-10 rounded-xl bg-gradient-to-r from-primary-600 to-indigo-600 hover:from-primary-500 hover:to-indigo-500 text-white flex items-center justify-center shadow-lg shadow-primary-500/30 disabled:opacity-70 transition-all cursor-pointer"
                    >
                        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    </button>
                </div>
            </form>

            {/* Quick-Try Chips */}
            <div className="flex flex-wrap gap-1.5 mb-4">
                {QUICK_PROMPTS.map((qp) => (
                    <button
                        key={qp}
                        type="button"
                        disabled={loading}
                        onClick={() => handlePlan(qp)}
                        className="text-[11px] px-2.5 py-1 rounded-full bg-gray-100 dark:bg-white/5 hover:bg-primary-500/10 hover:text-primary-500 dark:hover:text-primary-400 text-gray-600 dark:text-gray-400 border border-gray-200/70 dark:border-white/10 transition-colors cursor-pointer text-left disabled:opacity-50"
                    >
                        ✨ {qp}
                    </button>
                ))}
            </div>

            {/* Smooth Inline Loading Status */}
            {loading && (
                <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-primary-500/10 border border-primary-500/20 text-xs text-primary-500 dark:text-primary-300 mb-3 animate-pulse">
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span className="font-medium">
                        Finding fastest routes &amp; matching your seat preferences...
                    </span>
                </div>
            )}

            {/* Error State */}
            {error && (
                <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/20 text-xs text-red-500 dark:text-red-400 mb-3">
                    {error}
                </div>
            )}

            {/* AI Results */}
            {result && result.routes?.length > 0 && (
                <div className="space-y-3 pt-3 border-t border-gray-200/60 dark:border-white/10 animate-fade-in">
                    {/* Parsed Intent Pills */}
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-500/10 text-primary-600 dark:text-primary-400 font-semibold">
                            <MapPin className="w-3 h-3" />
                            {result.parsedIntent.originCity} → {result.parsedIntent.destinationCity}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gray-100 dark:bg-white/10 text-gray-700 dark:text-gray-300 font-medium">
                            <Calendar className="w-3 h-3" />
                            {result.parsedIntent.travelDate}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gray-100 dark:bg-white/10 text-gray-700 dark:text-gray-300 font-medium">
                            <Users className="w-3 h-3" />
                            {result.parsedIntent.passengers} Pax
                        </span>
                        {result.parsedIntent.seatPreference !== 'ANY' && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold">
                                <Armchair className="w-3 h-3" />
                                {result.parsedIntent.seatPreference}
                            </span>
                        )}
                    </div>

                    {/* AI Summary */}
                    <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed bg-primary-500/5 border border-primary-500/15 rounded-xl px-3 py-2">
                        {result.summary}
                    </p>

                    {/* Top Recommended Route Card */}
                    {result.routes.slice(0, 2).map((route, idx) => {
                        const firstLeg = route.legs[0]
                        const lastLeg = route.legs[route.legs.length - 1]
                        const leg0Seats = route.recommendedSeats?.[0] || []

                        return (
                            <div
                                key={idx}
                                className={`p-4 rounded-2xl border transition-all ${
                                    idx === 0
                                        ? 'bg-gradient-to-br from-primary-500/10 via-transparent to-indigo-500/5 border-primary-500/30'
                                        : 'bg-gray-50/70 dark:bg-dark-900/50 border-gray-200/70 dark:border-white/10'
                                }`}
                            >
                                <div className="flex items-center justify-between gap-2 mb-2">
                                    <div className="flex items-center gap-2">
                                        {idx === 0 && (
                                            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-primary-600 text-white">
                                                AI Top Pick
                                            </span>
                                        )}
                                        <span className="text-xs font-bold text-gray-800 dark:text-gray-200">
                                            {firstLeg?.carrierName}
                                        </span>
                                        <span className="text-[11px] text-gray-500">
                                            {route.transfers === 0 ? 'Direct' : `${route.transfers} Stop`}
                                        </span>
                                    </div>
                                    <span className="text-lg font-black text-primary-600 dark:text-primary-400">
                                        ₹{Number(route.totalPrice).toLocaleString('en-IN')}
                                    </span>
                                </div>

                                <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-300 mb-2.5">
                                    <div>
                                        <span className="font-bold text-gray-900 dark:text-white">{formatTime(firstLeg?.departureTime)}</span>{' '}
                                        <span className="text-gray-500">{firstLeg?.originCity}</span>
                                    </div>
                                    <div className="flex items-center gap-1 text-[11px] text-gray-400">
                                        <Clock className="w-3 h-3" />
                                        {formatDuration(route.totalDurationMinutes)}
                                    </div>
                                    <div>
                                        <span className="font-bold text-gray-900 dark:text-white">{formatTime(lastLeg?.arrivalTime)}</span>{' '}
                                        <span className="text-gray-500">{lastLeg?.destinationCity}</span>
                                    </div>
                                </div>

                                {/* Recommended Seats */}
                                {leg0Seats.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1.5 mb-3">
                                        <span className="text-[11px] text-gray-500">Auto-picked seats:</span>
                                        {leg0Seats.map((s) => (
                                            <span
                                                key={s.seatNo}
                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[11px] font-bold border border-emerald-500/20"
                                            >
                                                <Armchair className="w-3 h-3" />
                                                {s.coachNo ? `${s.coachNo}-` : ''}{s.seatNo} ({s.reason})
                                            </span>
                                        ))}
                                    </div>
                                )}

                                <button
                                    type="button"
                                    onClick={() => handleBookRecommended(route)}
                                    className="w-full btn-primary py-2.5 px-4 text-xs font-bold flex items-center justify-center gap-2 rounded-xl cursor-pointer"
                                >
                                    {!isAuthenticated && <Lock className="w-3.5 h-3.5" />}
                                    Book with Recommended Seats
                                    <ArrowRight className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        )
                    })}

                    <button
                        type="button"
                        onClick={handleSeeAllResults}
                        className="w-full text-center text-xs font-semibold text-primary-500 hover:text-primary-400 py-1 cursor-pointer"
                    >
                        View all routes for {result.parsedIntent.originCity} → {result.parsedIntent.destinationCity} →
                    </button>
                </div>
            )}
        </div>
    )
}
