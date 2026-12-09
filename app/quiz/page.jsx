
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

const QuizPage = () => {
    const params = useSearchParams()
    const router = useRouter()

    const language = params.get('language') || 'environmental science'
    const difficulty = params.get('difficulty') || 'beginner'
    const topic = params.get('topic') || 'random'
    const parsedNum = Number(params.get('numQuestions'))
    const numQuestions =
        Number.isInteger(parsedNum) && parsedNum > 0 ? parsedNum : 5
    const retakeId = params.get('retake') || ''

    const [quiz, setQuiz] = useState([])
    const [attemptKey, setAttemptKey] = useState(() => retakeId || 'initial')
    const [isLoading, setIsLoading] = useState(true)
    const [error, setError] = useState('')

    const [numSubmitted, setNumSubmitted] = useState(0)
    const [numCorrect, setNumCorrect] = useState(0)
    const [progress, setProgress] = useState(0)

    const scaleX = useSpring(progress, {
        stiffness: 100,
        damping: 30,
        restDelta: 0.002,
    })

    useEffect(() => {
        let isCancelled = false

        const currentSettings = {
            language,
            difficulty,
            topic,
            numQuestions,
        }

        const loadQuiz = async () => {
            setIsLoading(true)
            setError('')
            setQuiz([])
            setNumSubmitted(0)
            setNumCorrect(0)
            setProgress(0)
            scaleX.set(0)
            setAttemptKey(retakeId || String(Date.now()))

            if (retakeId) {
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
                    body: JSON.stringify({
                        language,
                        difficulty,
                        topic,
                        numQuestions,
                        previousQuestions,
                    }),
                })

                if (!response.ok) {
                    const message = await response.text()
                    throw new Error(message || 'Failed to generate quiz.')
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
                console.error('Quiz generation failed:', err)
                if (!isCancelled) {
                    setError(
                        err.message || 'Something went wrong. Please try again.'
                    )
                }
            } finally {
                if (!isCancelled) {
                    setIsLoading(false)
                }
            }
        }

        loadQuiz()

        return () => {
            isCancelled = true
        }
    }, [language, difficulty, topic, numQuestions, retakeId, scaleX])

    useEffect(() => {
        const newProgress =
            numQuestions > 0 ? numSubmitted / numQuestions : 0

        setProgress(newProgress)
        scaleX.set(newProgress)

        if (
            !isLoading &&
            quiz.length > 0 &&
            numSubmitted >= numQuestions &&
            numQuestions > 0
        ) {
            const score = numCorrect / numSubmitted
            const incorrect = numSubmitted - numCorrect

            saveCompletedQuizContext(
                { language, difficulty, topic, numQuestions },
                quiz.map((q) => q.query)
            )

            router.push(
                `/end-screen?score=${score}&correct=${numCorrect}&incorrect=${incorrect}&language=${encodeURIComponent(
                    language
                )}&difficulty=${encodeURIComponent(
                    difficulty
                )}&topic=${encodeURIComponent(topic)}&numQuestions=${numQuestions}`
            )
        }
    }, [
        numSubmitted,
        numCorrect,
        numQuestions,
        isLoading,
        quiz,
        language,
        difficulty,
        topic,
        router,
        scaleX,
    ])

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
                />
            ) : error ? (
                <div className="mx-auto max-w-xl px-6 pt-16 text-center">
                    <h2 className="text-2xl font-semibold">
                        Unable to generate your quiz
                    </h2>
                    <p className="mt-4 text-gray-600">{error}</p>
                    <button
                        className="mt-6 rounded-lg bg-green-700 px-5 py-3 text-white"
                        onClick={() => window.location.reload()}
                    >
                        Try Again
                    </button>
                </div>
            ) : (
                <div className="pt-12">
                    <h1 className="mb-8 text-center text-2xl font-semibold">
                        Environmental Quiz
                    </h1>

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
