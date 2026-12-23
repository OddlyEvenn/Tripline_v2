import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { authApi, TOKEN_STORAGE_KEY } from '../api/axios'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null)
    const [loading, setLoading] = useState(true)
    const authEpochRef = useRef(0)

    // On mount, try to fetch the current user from the cookie or Bearer token
    useEffect(() => {
        const mountEpoch = authEpochRef.current
        authApi.getMe()
            .then(res => {
                if (authEpochRef.current === mountEpoch) setUser(res.data)
            })
            .catch(() => {
                // Never overwrite a user who logged in while initial getMe() was in-flight
                if (authEpochRef.current === mountEpoch) setUser(null)
            })
            .finally(() => setLoading(false))
    }, [])

    const login = async (credentials) => {
        const res = await authApi.login(credentials)
        authEpochRef.current += 1
        if (res.data?.token) {
            localStorage.setItem(TOKEN_STORAGE_KEY, res.data.token)
        }
        setUser(res.data)
        return res.data
    }

    const register = async (data) => {
        const res = await authApi.register(data)
        // Don't set user yet; verification required
        return res.data
    }

    const verifyEmail = async (data) => {
        const res = await authApi.verifyEmail(data)
        authEpochRef.current += 1
        if (res.data?.token) {
            localStorage.setItem(TOKEN_STORAGE_KEY, res.data.token)
        }
        setUser(res.data)
        return res.data
    }

    const logout = async () => {
        authEpochRef.current += 1
        try {
            await authApi.logout()
        } finally {
            localStorage.removeItem(TOKEN_STORAGE_KEY)
            setUser(null)
        }
    }

    const updateProfile = async (data) => {
        const res = await authApi.updateProfile(data)
        setUser(res.data)
        return res.data
    }

    const isAdmin = user?.role === 'ADMIN'
    const isAuthenticated = !!user

    return (
        <AuthContext.Provider value={{ user, loading, isAuthenticated, isAdmin, login, register, verifyEmail, logout, updateProfile }}>
            {children}
        </AuthContext.Provider>
    )
}

export function useAuth() {
    const ctx = useContext(AuthContext)
    if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
    return ctx
}
