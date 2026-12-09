'use client'

import { useEffect, useRef, useState } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { pickRandom } from '../utils'
import {
    HOME_FORM_STORAGE_KEY,
    formatTopicLabel,
    isPredefinedTopic,
    resolveEffectiveTopic,
} from '../utils/topicUtils'
import { endMessages } from '../constants/endMessages'
import { gifs } from '../constants/gifs'
import useWindowSize from 'react-use/lib/useWindowSize'
import Confetti from 'react-confetti'
import { FiRefreshCw } from 'react-icons/fi'
import LoadingScreen from '../components/LoadingScreen'
import {
    getStoredQuizContext,
    hasValidQuizSettings,
    savePendingRetakeQuiz,
    validateAndFilterQuestions,
} from '../utils/quizUtils'

const RETAKE_ERROR_MESSAGE =
    'Unable to generate a new quiz. Please try again.'

const EndScreen = () => {
    const router = useRouter()
    const params = useSearchParams()
    const score = Number(params.get('score') || 0)
    const correct = Number(params.get('correct') || 0)
    const incorrect = Number(params.get('incorrect') || 0)

    const urlTopic = params.get('topic') || ''
    const urlDifficulty = params.get('difficulty')
    const urlNumQuestions = params.get('numQuestions')
    const urlLanguage = params.get('language')

    const resolvedUrlTopic = resolveEffectiveTopic(urlTopic)
    const displayTopic = formatTopicLabel(resolvedUrlTopic)

    const [message, setMessage] = useState('')
    const [gif, setGif] = useState('')
    const [isRetaking, setIsRetaking] = useState(false)
    const [retakeError, setRetakeError] = useState('')
    const [retakeTopicLabel, setRetakeTopicLabel] = useState(displayTopic)
    const retakeInFlightRef = useRef(false)

    const { width, height } = useWindowSize()

    const percentage = Math.round(score * 100)

    let resultTitle = 'Keep Learning!'
    let resultDescription =
        'Every small step towards environmental awareness makes a difference.'

    if (percentage === 100) {
        resultTitle = 'Excellent Work!'
        resultDescription =
            'Perfect score! You have demonstrated excellent environmental knowledge.'
    } else if (percentage >= 70) {
        resultTitle = 'Great Job!'
        resultDescription =
            'You have a good understanding of environmental topics. Keep it up!'
    }

    useEffect(() => {
        let grade = 'bad'

        if (score === 1) {
            grade = 'perfect'
        } else if (score >= 0.7) {
            grade = 'good'
        }

        setMessage(pickRandom(endMessages[grade]))
        setGif(pickRandom(gifs[grade]))
    }, [score])

    useEffect(() => {
        setIsRetaking(false)
        setRetakeError('')
        retakeInFlightRef.current = false
        setRetakeTopicLabel(displayTopic)
    }, [score, correct, incorrect, displayTopic])

    const handleRetakeQuiz = async () => {
        if (isRetaking || retakeInFlightRef.current) return

        setRetakeError('')

        const urlSettings =
            resolvedUrlTopic && urlDifficulty && urlNumQuestions
                ? {
                      language: urlLanguage || 'environmental science',
                      difficulty: urlDifficulty,
                      topic: resolvedUrlTopic,
                      numQuestions: Number(urlNumQuestions),
                  }
                : null

        const { settings: storedSettings, previousQuestions } =
            getStoredQuizContext()

        const normalizedStoredSettings = storedSettings
            ? {
                  ...storedSettings,
                  topic: resolveEffectiveTopic(storedSettings.topic),
              }
            : null

        const activeSettings = hasValidQuizSettings(urlSettings)
            ? urlSettings
            : hasValidQuizSettings(normalizedStoredSettings)
            ? normalizedStoredSettings
            : null

        if (!activeSettings) {
            setRetakeError(RETAKE_ERROR_MESSAGE)
            return
        }

        setRetakeTopicLabel(formatTopicLabel(activeSettings.topic))
        retakeInFlightRef.current = true
        setIsRetaking(true)

        try {
            const response = await fetch('/api/chat', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    language: activeSettings.language,
                    difficulty: activeSettings.difficulty,
                    topic: activeSettings.topic,
                    numQuestions: activeSettings.numQuestions,
                    previousQuestions,
                }),
            })

            if (!response.ok) {
                const rawMessage = await response.text()
                let parsedMessage = rawMessage
                try {
                    const errJson = rawMessage ? JSON.parse(rawMessage) : null
                    if (errJson?.error) parsedMessage = errJson.error
                } catch {
                    // Plain-text error response
                }
                throw new Error(parsedMessage || 'Failed to generate quiz.')
            }

            const data = await response.json()
            const { validQuestions } = validateAndFilterQuestions(
                data?.questions,
                previousQuestions
            )

            if (validQuestions.length !== activeSettings.numQuestions) {
                throw new Error(
                    'Generated quiz did not contain the expected number of unique questions.'
                )
            }

            const attemptId = `${Date.now()}-${Math.random()
                .toString(36)
                .slice(2, 8)}`
            savePendingRetakeQuiz(attemptId, activeSettings, validQuestions)

            const nextParams = new URLSearchParams({
                language: activeSettings.language,
                difficulty: activeSettings.difficulty,
                topic: activeSettings.topic,
                numQuestions: String(activeSettings.numQuestions),
                retake: attemptId,
            })

            if (!isPredefinedTopic(activeSettings.topic)) {
                nextParams.set('custom', '1')
            }

            router.push(`/quiz?${nextParams.toString()}`)
        } catch (err) {
            console.error('Retake quiz failed:', err)
            setRetakeError(RETAKE_ERROR_MESSAGE)
            setIsRetaking(false)
            retakeInFlightRef.current = false
        }
    }

    const handleTryAnotherQuiz = () => {
        if (typeof window !== 'undefined') {
            try {
                window.sessionStorage.removeItem(HOME_FORM_STORAGE_KEY)
            } catch {
                // Ignore storage errors
            }
        }
        router.push('/')
    }

    if (isRetaking) {
        return (
            <LoadingScreen
                responseStream=""
                message="Generating a fresh quiz on the same topic..."
                topicLabel={retakeTopicLabel}
            />
        )
    }

    return (
        <main className="min-h-screen grid place-items-center px-4 py-12">
            {percentage >= 80 && (
                <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
                    <Confetti
                        width={width}
                        height={height}
                        numberOfPieces={180}
                        recycle={true}
                        gravity={0.25}
                    />
                </div>
            )}

            <section className="z-10 w-full max-w-2xl text-center">
                <p className="text-sm uppercase tracking-[0.25em] text-emerald-400">
                    Environmental Quiz Generator
                </p>

                <h1 className="mt-5 text-4xl sm:text-5xl font-bold">
                    {resultTitle}
                </h1>

                {displayTopic && (
                    <p className="mt-3 text-sm sm:text-base font-medium text-emerald-300">
                        Topic: {displayTopic}
                    </p>
                )}

                <div className="mt-8 rounded-2xl border border-emerald-400/40 p-8">
                    <p className="text-sm uppercase tracking-widest text-white/70">
                        Your Final Score
                    </p>

                    <p className="mt-3 text-6xl sm:text-7xl font-bold text-emerald-400">
                        {percentage}%
                    </p>

                    <div className="mt-6 grid grid-cols-2 gap-4">
                        <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/30 p-4">
                            <p className="text-sm text-white/70">
                                Correct Answers
                            </p>
                            <p className="mt-2 text-3xl font-bold text-emerald-400">
                                {correct}
                            </p>
                        </div>

                        <div className="rounded-xl bg-red-500/10 border border-red-400/30 p-4">
                            <p className="text-sm text-white/70">
                                Incorrect Answers
                            </p>
                            <p className="mt-2 text-3xl font-bold text-red-400">
                                {incorrect}
                            </p>
                        </div>
                    </div>

                    <div className="mt-6 h-3 overflow-hidden rounded-full bg-white/10">
                        <div
                            className="h-full rounded-full bg-emerald-400 transition-all"
                            style={{
                                width: `${Math.max(0, Math.min(100, percentage))}%`,
                            }}
                        />
                    </div>

                    <p className="mt-6 text-base text-white/80">
                        {resultDescription}
                    </p>
                </div>

                {gif && (
                    <iframe
                        src={gif}
                        title="Quiz result celebration"
                        width="100%"
                        height="250"
                        className="mx-auto mt-8 max-w-md rounded-xl"
                        allowFullScreen
                    />
                )}

                <p className="mt-6 text-xl">{message}</p>

                <p className="mt-4 text-sm text-white/70">
                    Learning about our planet is the first step towards
                    protecting it. Take another quiz to keep building your
                    environmental knowledge!
                </p>

                {retakeError && (
                    <div
                        role="alert"
                        className="mx-auto mt-6 max-w-md rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-300"
                    >
                        {retakeError}
                    </div>
                )}

                <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4">
                    <button
                        type="button"
                        disabled={isRetaking}
                        onClick={handleRetakeQuiz}
                        className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-emerald-500 px-7 py-3 font-semibold uppercase text-stone-950 transition hover:bg-emerald-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <FiRefreshCw size={18} />
                        Retake Quiz
                    </button>

                    <button
                        type="button"
                        disabled={isRetaking}
                        className="w-full sm:w-auto rounded-lg border-2 border-emerald-400 px-7 py-3 font-semibold uppercase text-emerald-400 transition hover:bg-emerald-400/20 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                        onClick={handleTryAnotherQuiz}
                    >
                        Try Another Quiz
                    </button>
                </div>
            </section>
        </main>
    )
}

export default EndScreen
