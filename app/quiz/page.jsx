'use client'

import { useEffect, useState } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { motion, useSpring } from 'framer-motion'

import LoadingScreen from '../components/LoadingScreen'
import Question from '../components/Question'
import {
    areSameQuizSettings,
    consumePendingRetakeQuiz,
    getStoredQuizContext,
    saveCompletedQuizContext,
    validateAndFilterQuestions,
} from '../utils/quizUtils'
import {
    EMPTY_TOPIC_ERROR,
    HOME_FORM_STORAGE_KEY,
    OTHER_TOPIC_VALUE,
    formatTopicLabel,
    isPredefinedTopic,
    resolveEffectiveTopic,
    validateCustomTopicBasic,
} from '../utils/topicUtils'

const NON_RETRYABLE_ERROR_CODES = new Set([
    'EMPTY_TOPIC',
    'INVALID_TOPIC',
    'UNRELATED_TOPIC',
])

const QuizPage = () => {
    const params = useSearchParams()
    const router = useRouter()

    const language = params.get('language') || 'environmental science'
    const difficulty = params.get('difficulty') || 'beginner'
    const rawTopic = params.get('topic') || 'random'
    const rawCustomTopic = params.get('customTopic') || ''
    const isCustomParam = params.get('custom') === '1'
    const parsedNum = Number(params.get('numQuestions'))
    const numQuestions =
        Number.isInteger(parsedNum) && parsedNum > 0 ? parsedNum : 5
    const retakeId = params.get('retake') || ''

    const effectiveTopic = resolveEffectiveTopic(rawTopic, rawCustomTopic)
    const isCustomTopic =
        isCustomParam ||
        rawTopic.trim().toLowerCase() === OTHER_TOPIC_VALUE ||
        (Boolean(effectiveTopic) && !isPredefinedTopic(effectiveTopic))
    const displayTopic = formatTopicLabel(effectiveTopic)

    const [quiz, setQuiz] = useState([])
    const [attemptKey, setAttemptKey] = useState(() => retakeId || 'initial')
    const [isLoading, setIsLoading] = useState(true)
    const [error, setError] = useState('')
    const [errorCode, setErrorCode] = useState('')
    const [retryAttempt, setRetryAttempt] = useState(0)

    const [numSubmitted, setNumSubmitted] = useState(0)
    const [numCorrect, setNumCorrect] = useState(0)
    const [progress, setProgress] = useState(0)

    const scaleX = useSpring(progress, {
        stiffness: 100,
        damping: 30,
        restDelta: 0.002,
    })

    useEffect(() => {
        const controller = new AbortController()
        let isCancelled = false

        const currentSettings = {
            language,
            difficulty,
            topic: effectiveTopic,
            numQuestions,
        }

        const loadQuiz = async () => {
            setIsLoading(true)
            setError('')
            setErrorCode('')
            setQuiz([])
            setNumSubmitted(0)
            setNumCorrect(0)
            setProgress(0)
            scaleX.set(0)
            setAttemptKey(
                retakeId
                    ? `${retakeId}-${retryAttempt}`
                    : `${Date.now()}-${retryAttempt}`
            )

            if (!effectiveTopic) {
                setError(EMPTY_TOPIC_ERROR)
                setErrorCode('EMPTY_TOPIC')
                setIsLoading(false)
                return
            }

            if (!isPredefinedTopic(effectiveTopic)) {
                const basicCheck = validateCustomTopicBasic(effectiveTopic)
                if (!basicCheck.valid) {
                    setError(basicCheck.error)
                    setErrorCode('INVALID_TOPIC')
                    setIsLoading(false)
                    return
                }
            }

            if (retakeId && retryAttempt === 0) {
                const preloadedQuestions = consumePendingRetakeQuiz(
                    retakeId,
                    currentSettings
                )
                if (preloadedQuestions) {
                    saveCompletedQuizContext(
                        currentSettings,
                        preloadedQuestions.map((q) => q.query)
                    )
                    if (!isCancelled) {
                        setQuiz(preloadedQuestions)
                        setIsLoading(false)
                        window.scrollTo({ top: 0, behavior: 'auto' })
                    }
                    return
                }
            }

            try {
                const {
                    settings: storedSettings,
                    previousQuestions: storedPreviousQuestions,
                } = getStoredQuizContext()

                const previousQuestions = areSameQuizSettings(
                    storedSettings,
                    currentSettings
                )
                    ? storedPreviousQuestions
                    : []

                const response = await fetch('/api/chat', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    signal: controller.signal,
                    body: JSON.stringify({
                        language,
                        difficulty,
                        topic: effectiveTopic,
                        numQuestions,
                        previousQuestions,
                    }),
                })

                if (!response.ok) {
                    const rawMessage = await response.text()
                    let parsedMessage = rawMessage
                    let parsedCode = ''

                    try {
                        const errJson = rawMessage ? JSON.parse(rawMessage) : null
                        if (errJson?.error) parsedMessage = errJson.error
                        if (errJson?.code) parsedCode = errJson.code
                    } catch {
                        // Plain-text error response
                    }

                    const fetchErr = new Error(
                        parsedMessage || 'Failed to generate quiz.'
                    )
                    fetchErr.code = parsedCode
                    throw fetchErr
                }

                const data = await response.json()
                const { validQuestions } = validateAndFilterQuestions(
                    data?.questions,
                    previousQuestions
                )

                if (validQuestions.length !== numQuestions) {
                    throw new Error(
                        'No valid questions were returned. Please try again.'
                    )
                }

                saveCompletedQuizContext(
                    currentSettings,
                    validQuestions.map((q) => q.query)
                )

                if (!isCancelled) {
                    setQuiz(validQuestions)
                    window.scrollTo({ top: 0, behavior: 'auto' })
                }
            } catch (err) {
                if (err?.name === 'AbortError' || isCancelled) return
                console.error('Quiz generation failed:', err)
                setError(
                    err.message || 'Something went wrong. Please try again.'
                )
                setErrorCode(err.code || '')
            } finally {
                if (!isCancelled) {
                    setIsLoading(false)
                }
            }
        }

        loadQuiz()

        return () => {
            isCancelled = true
            controller.abort()
        }
    }, [
        language,
        difficulty,
        effectiveTopic,
        numQuestions,
        retakeId,
        retryAttempt,
        scaleX,
    ])

    useEffect(() => {
        const totalQuestions = quiz.length || numQuestions
        const newProgress =
            totalQuestions > 0 ? numSubmitted / totalQuestions : 0

        setProgress(newProgress)
        scaleX.set(newProgress)

        if (!isLoading && quiz.length > 0 && numSubmitted >= quiz.length) {
            const score = numCorrect / numSubmitted
            const incorrect = numSubmitted - numCorrect

            saveCompletedQuizContext(
                { language, difficulty, topic: effectiveTopic, numQuestions },
                quiz.map((q) => q.query)
            )

            const endParams = new URLSearchParams({
                score: String(score),
                correct: String(numCorrect),
                incorrect: String(incorrect),
                language,
                difficulty,
                topic: effectiveTopic,
                numQuestions: String(numQuestions),
            })

            if (isCustomTopic) {
                endParams.set('custom', '1')
            }

            router.push(`/end-screen?${endParams.toString()}`)
        }
    }, [
        numSubmitted,
        numCorrect,
        numQuestions,
        quiz,
        isLoading,
        language,
        difficulty,
        effectiveTopic,
        isCustomTopic,
        router,
        scaleX,
    ])

    const handleEditTopicAndSettings = () => {
        if (typeof window !== 'undefined') {
            try {
                const isTopicIssue = NON_RETRYABLE_ERROR_CODES.has(errorCode)
                window.sessionStorage.setItem(
                    HOME_FORM_STORAGE_KEY,
                    JSON.stringify({
                        topic: isCustomTopic
                            ? OTHER_TOPIC_VALUE
                            : effectiveTopic || 'random',
                        customTopic: isCustomTopic ? effectiveTopic : '',
                        difficulty,
                        numQuestions: String(numQuestions),
                        restorePending: true,
                        error: isTopicIssue ? error : '',
                    })
                )
            } catch {
                // Ignore storage errors
            }
        }

        router.push('/')
    }

    const handleRetry = () => {
        if (isLoading) return
        setRetryAttempt((prev) => prev + 1)
    }

    const showRetryButton = !NON_RETRYABLE_ERROR_CODES.has(errorCode)

    return (
        <div>
            <motion.div className="progress-bar" style={{ scaleX }} />

            {isLoading ? (
                <LoadingScreen
                    responseStream=""
                    message={
                        retakeId
                            ? 'Generating a fresh quiz on the same topic...'
                            : 'Generating Quiz...'
                    }
                    topicLabel={displayTopic}
                />
            ) : error ? (
                <div className="min-h-screen grid place-items-center px-4 py-16">
                    <div className="mx-auto w-full max-w-xl rounded-2xl border border-emerald-400/30 bg-stone-900/60 p-8 text-center">
                        <h2 className="text-2xl font-semibold text-white">
                            Unable to generate your quiz
                        </h2>
                        {displayTopic && (
                            <p className="mt-2 text-sm text-emerald-300/80">
                                Topic: {displayTopic}
                            </p>
                        )}
                        <p
                            role="alert"
                            className="mt-4 text-sm sm:text-base text-red-300"
                        >
                            {error}
                        </p>
                        <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
                            <button
                                type="button"
                                className="rounded-lg border-2 border-emerald-400 px-5 py-2.5 text-sm font-semibold uppercase text-emerald-400 transition hover:bg-emerald-400/20"
                                onClick={handleEditTopicAndSettings}
                            >
                                Edit Topic &amp; Settings
                            </button>
                            {showRetryButton && (
                                <button
                                    type="button"
                                    disabled={isLoading}
                                    className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold uppercase text-white transition hover:bg-emerald-500 disabled:opacity-50"
                                    onClick={handleRetry}
                                >
                                    Try Again
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            ) : (
                <div className="pt-12 pb-16">
                    <div className="mb-8 text-center">
                        <h1 className="text-2xl sm:text-3xl font-semibold">
                            Environmental Quiz
                        </h1>
                        {displayTopic && (
                            <p className="mt-2 text-sm sm:text-base text-emerald-300">
                                Topic: {displayTopic}
                            </p>
                        )}
                    </div>

                    {quiz.map((question, index) => (
                        <div className="mb-12" key={`${attemptKey}-${index}`}>
                            <Question
                                question={question}
                                id={index}
                                setNumSubmitted={setNumSubmitted}
                                setNumCorrect={setNumCorrect}
                            />
                        </div>
                    ))}
                </div>
            )}
        </div>
    )
}

export default QuizPage
