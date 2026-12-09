'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { FiGithub } from 'react-icons/fi'

import {
    ENVIRONMENTAL_TOPIC_OPTIONS,
    HOME_FORM_STORAGE_KEY,
    MAX_CUSTOM_TOPIC_LENGTH,
    OTHER_TOPIC_VALUE,
    normalizeCustomTopic,
    resolveEffectiveTopic,
    validateCustomTopicBasic,
} from './utils/topicUtils'

const HomePage = () => {
    const router = useRouter()
    const customTopicInputRef = useRef(null)

    const [topic, setTopic] = useState('random')
    const [customTopic, setCustomTopic] = useState('')
    const [difficulty, setDifficulty] = useState('beginner')
    const [numQuestions, setNumQuestions] = useState('5')
    const [topicError, setTopicError] = useState('')
    const [isSubmitting, setIsSubmitting] = useState(false)

    const isOtherSelected = topic === OTHER_TOPIC_VALUE
    const normalizedLength = normalizeCustomTopic(customTopic).length

    useEffect(() => {
        if (typeof window === 'undefined') return

        const resetSubmitting = () => setIsSubmitting(false)
        window.addEventListener('pageshow', resetSubmitting)
        window.addEventListener('popstate', resetSubmitting)

        try {
            const rawSaved = window.sessionStorage.getItem(HOME_FORM_STORAGE_KEY)
            if (rawSaved) {
                const saved = JSON.parse(rawSaved)
                if (saved?.restorePending) {
                    if (typeof saved.topic === 'string' && saved.topic) {
                        setTopic(saved.topic)
                    }
                    if (typeof saved.customTopic === 'string') {
                        setCustomTopic(saved.customTopic)
                    }
                    if (typeof saved.difficulty === 'string' && saved.difficulty) {
                        setDifficulty(saved.difficulty)
                    }
                    if (typeof saved.numQuestions === 'string' && saved.numQuestions) {
                        setNumQuestions(saved.numQuestions)
                    }
                    if (typeof saved.error === 'string' && saved.error) {
                        setTopicError(saved.error)
                    }

                    window.sessionStorage.setItem(
                        HOME_FORM_STORAGE_KEY,
                        JSON.stringify({ ...saved, restorePending: false, error: '' })
                    )
                }
            }
        } catch {
            // Ignore malformed sessionStorage state
        }

        return () => {
            window.removeEventListener('pageshow', resetSubmitting)
            window.removeEventListener('popstate', resetSubmitting)
        }
    }, [])

    const handleTopicChange = (event) => {
        const nextTopic = event.target.value
        setTopic(nextTopic)
        setTopicError('')

        if (nextTopic === OTHER_TOPIC_VALUE) {
            setTimeout(() => {
                customTopicInputRef.current?.focus()
            }, 50)
        }
    }

    const handleCustomTopicChange = (event) => {
        setCustomTopic(event.target.value)
        if (topicError) {
            setTopicError('')
        }
    }

    const handleSubmit = (event) => {
        event.preventDefault()
        if (isSubmitting) return

        let effectiveTopic = topic
        let trimmedCustomTopic = ''

        if (isOtherSelected) {
            const validation = validateCustomTopicBasic(customTopic)
            if (!validation.valid) {
                setTopicError(validation.error)
                customTopicInputRef.current?.focus()
                return
            }
            trimmedCustomTopic = validation.normalized
            effectiveTopic = resolveEffectiveTopic(topic, trimmedCustomTopic)
        }

        setTopicError('')
        setIsSubmitting(true)

        if (typeof window !== 'undefined') {
            try {
                window.sessionStorage.setItem(
                    HOME_FORM_STORAGE_KEY,
                    JSON.stringify({
                        topic,
                        customTopic: trimmedCustomTopic || customTopic,
                        difficulty,
                        numQuestions,
                        restorePending: false,
                        error: '',
                    })
                )
            } catch {
                // Ignore storage quota errors
            }
        }

        const queryParams = new URLSearchParams({
            language: 'environmental science',
            difficulty,
            topic: effectiveTopic,
            numQuestions,
        })

        if (isOtherSelected) {
            queryParams.set('custom', '1')
        }

        router.push(`/quiz?${queryParams.toString()}`)
    }

    const helperId = 'custom-topic-helper'
    const errorId = 'custom-topic-error'
    const describedBy = topicError ? `${helperId} ${errorId}` : helperId

    return (
        <div className="min-h-screen grid place-items-center px-4 pt-12 pb-16">
            <div className="w-full max-w-3xl">
                <h1 className="text-center text-4xl md:text-6xl font-bold bg-gradient-to-r from-emerald-500 via-green-400 to-teal-500 bg-clip-text text-transparent q-animate-gradient">
                    Environmental Quiz Generator
                </h1>

                <p className="mt-4 text-center text-sm sm:text-base text-white/70">
                    Learn about our planet through AI-generated quizzes.
                </p>

                <form
                    onSubmit={handleSubmit}
                    noValidate
                    className="mt-12 w-full sm:w-[80%] mx-auto"
                >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6">
                        {/* ENVIRONMENTAL CATEGORY */}
                        <div className="flex flex-col">
                            <label htmlFor="topic" className="uppercase text-xs mb-2">
                                Environmental Category
                            </label>
                            <select
                                id="topic"
                                value={topic}
                                onChange={handleTopicChange}
                                disabled={isSubmitting}
                                className="quiz-select"
                            >
                                {ENVIRONMENTAL_TOPIC_OPTIONS.map((option) => (
                                    <option key={option.value} value={option.value}>
                                        {option.label}
                                    </option>
                                ))}
                            </select>
                        </div>

                        {/* DIFFICULTY */}
                        <div className="flex flex-col">
                            <label htmlFor="difficulty" className="uppercase text-xs mb-2">
                                Difficulty
                            </label>
                            <select
                                id="difficulty"
                                value={difficulty}
                                onChange={(e) => setDifficulty(e.target.value)}
                                disabled={isSubmitting}
                                className="quiz-select"
                            >
                                <option value="beginner">Beginner</option>
                                <option value="intermediate">Intermediate</option>
                                <option value="advanced">Advanced</option>
                            </select>
                        </div>

                        {/* CUSTOM TOPIC INPUT (DYNAMIC) */}
                        <AnimatePresence initial={false}>
                            {isOtherSelected && (
                                <motion.div
                                    key="custom-topic-field"
                                    initial={{ opacity: 0, y: -6 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -6 }}
                                    transition={{ duration: 0.18 }}
                                    className="flex flex-col sm:col-span-2"
                                >
                                    <div className="flex items-center justify-between gap-2 mb-2">
                                        <label
                                            htmlFor="customTopic"
                                            className="uppercase text-xs"
                                        >
                                            Enter your own environmental topic
                                        </label>
                                        <span
                                            className={`text-xs ${
                                                normalizedLength >
                                                MAX_CUSTOM_TOPIC_LENGTH
                                                    ? 'text-red-400 font-semibold'
                                                    : 'text-white/50'
                                            }`}
                                        >
                                            {normalizedLength}/
                                            {MAX_CUSTOM_TOPIC_LENGTH}
                                        </span>
                                    </div>
                                    <input
                                        ref={customTopicInputRef}
                                        id="customTopic"
                                        name="customTopic"
                                        type="text"
                                        value={customTopic}
                                        onChange={handleCustomTopicChange}
                                        disabled={isSubmitting}
                                        placeholder="e.g., Microplastic pollution, Green buildings, Ocean acidification"
                                        aria-describedby={describedBy}
                                        aria-invalid={Boolean(topicError)}
                                        className={`quiz-input ${
                                            topicError
                                                ? 'border-2 border-red-400 focus:border-red-400 focus:ring-red-400/40'
                                                : 'border border-emerald-400/40'
                                        }`}
                                    />
                                    <p
                                        id={helperId}
                                        className="mt-1.5 text-xs text-white/65"
                                    >
                                        Enter a topic related to the environment
                                        or sustainability.
                                    </p>
                                    {topicError && (
                                        <p
                                            id={errorId}
                                            role="alert"
                                            className="mt-1.5 text-xs font-medium text-red-400"
                                        >
                                            {topicError}
                                        </p>
                                    )}
                                </motion.div>
                            )}
                        </AnimatePresence>

                        {/* NUMBER OF QUESTIONS */}
                        <div className="flex flex-col sm:col-span-2">
                            <label htmlFor="numQuestions" className="uppercase text-xs mb-2">
                                Number of Questions
                            </label>
                            <select
                                id="numQuestions"
                                value={numQuestions}
                                onChange={(e) => setNumQuestions(e.target.value)}
                                disabled={isSubmitting}
                                className="quiz-select"
                            >
                                <option value="5">5 Questions</option>
                                <option value="10">10 Questions</option>
                                <option value="15">15 Questions</option>
                                <option value="20">20 Questions</option>
                            </select>
                        </div>
                    </div>

                    <div className="mt-8 flex justify-center">
                        <button
                            type="submit"
                            disabled={isSubmitting}
                            className="q-button disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {isSubmitting
                                ? 'Generating Quiz...'
                                : 'Generate Environmental Quiz'}
                        </button>
                    </div>
                </form>
            </div>

            <a
                className="fixed bottom-0 flex items-center gap-2 pb-2 font-mono text-xs sm:text-sm text-white/70 transition hover:text-emerald-300"
                href="https://github.com/quentin-mckay/ai-quiz-generator"
                target="_blank"
                rel="noreferrer"
            >
                <FiGithub size={16} />
                AI-Powered Environmental Education
            </a>
        </div>
    )
}

export default HomePage
