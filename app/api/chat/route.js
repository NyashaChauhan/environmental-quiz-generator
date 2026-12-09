
import {
    hasValidQuizSettings,
    validateAndFilterQuestions,
} from '../../utils/quizUtils.js'

const GEMINI_API_URL =
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'
const MAX_GENERATION_ATTEMPTS = 3
const MAX_PREVIOUS_QUESTIONS = 50
const NON_RETRYABLE_STATUSES = new Set([400, 401, 403, 429])

const stripMarkdownFences = (text) => {
    const trimmed = text.trim()
    if (!trimmed.startsWith('```')) return trimmed
    return trimmed
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '')
        .trim()
}

const buildQuizPrompt = ({
    language,
    difficulty,
    topic,
    requestedCount,
    avoidQuestions,
}) => {
    const avoidSection =
        avoidQuestions.length > 0
            ? `
AVOID REPETITION:
Do NOT generate questions that are identical, rephrased, or substantially similar in concept to any of these previously generated questions:
${avoidQuestions.map((question, idx) => `${idx + 1}. ${question}`).join('\n')}
Create completely fresh questions exploring different facts, concepts, or scenarios within the category.
`
            : ''

    return `
You are an environmental science educator creating educational quizzes.

Generate exactly ${requestedCount} multiple-choice questions.
Subject: ${language || 'Environmental Science'}.
Category: ${topic === 'random' ? 'Choose a variety of environmental science topics' : topic}.
Difficulty: ${difficulty}.

STRICT REQUIREMENTS:
- Every question must be about the environment, ecology, or sustainability.
- Do NOT generate questions about programming, coding, JavaScript, Python, React, or CSS.
- Cover relevant environmental concepts, causes, effects, prevention, and solutions.
- Each question must have exactly four distinct answer choices.
- Questions must be factually accurate and appropriate for the requested difficulty.
- Avoid repeating questions.
- The correct answer must be represented by a zero-based index (0, 1, 2, or 3).
- Provide a brief explanation of why the correct answer is right.
${avoidSection}
Return ONLY valid JSON in this exact structure:
{
  "questions": [
    {
      "query": "Question text",
      "choices": ["Choice 1", "Choice 2", "Choice 3", "Choice 4"],
      "answer": 0,
      "explanation": "Explanation of the correct answer"
    }
  ]
}

Do not include Markdown fences or any text outside the JSON.
`
}

export async function POST(request) {
    try {
        let body
        try {
            body = await request.json()
        } catch {
            return new Response('Invalid JSON request body', { status: 400 })
        }

        const language =
            typeof body?.language === 'string' && body.language.trim()
                ? body.language.trim()
                : 'environmental science'
        const difficulty =
            typeof body?.difficulty === 'string' ? body.difficulty.trim() : ''
        const topic = typeof body?.topic === 'string' ? body.topic.trim() : ''
        const numQuestions = Number(body?.numQuestions)

        if (!hasValidQuizSettings({ language, difficulty, topic, numQuestions })) {
            return new Response(
                'Invalid quiz settings: topic, difficulty, and numQuestions are required.',
                { status: 400 }
            )
        }

        const apiKey = process.env.GEMINI_API_KEY

        if (!apiKey) {
            return new Response('Missing GEMINI_API_KEY in .env.local', {
                status: 500,
            })
        }

        const previousQuestions = Array.isArray(body?.previousQuestions)
            ? body.previousQuestions
                  .filter((q) => typeof q === 'string' && q.trim().length > 0)
                  .map((q) => q.trim())
                  .slice(-MAX_PREVIOUS_QUESTIONS)
            : []

        const acceptedQuestions = []
        let lastErrorMessage = 'Gemini returned an invalid or incomplete quiz.'
        let lastErrorStatus = 502

        for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS; attempt += 1) {
            const remainingNeeded = numQuestions - acceptedQuestions.length
            if (remainingNeeded <= 0) break

            const avoidList = [
                ...previousQuestions,
                ...acceptedQuestions.map((q) => q.query),
            ].slice(-MAX_PREVIOUS_QUESTIONS)

            const prompt = buildQuizPrompt({
                language,
                difficulty,
                topic,
                requestedCount: remainingNeeded,
                avoidQuestions: avoidList,
            })

            let response
            try {
                response = await fetch(GEMINI_API_URL, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'x-goog-api-key': apiKey,
                    },
                    body: JSON.stringify({
                        contents: [
                            {
                                parts: [{ text: prompt }],
                            },
                        ],
                        generationConfig: {
                            temperature:
                                previousQuestions.length > 0 || attempt > 0
                                    ? 0.85
                                    : 0.7,
                            responseMimeType: 'application/json',
                        },
                    }),
                })
            } catch (networkError) {
                console.error('Gemini network error:', networkError)
                lastErrorMessage = 'Network error while contacting Gemini API'
                lastErrorStatus = 502
                continue
            }

            let data = null
            try {
                data = await response.json()
            } catch {
                data = null
            }

            if (!response.ok) {
                console.error('Gemini API error:', response.status, data)
                lastErrorMessage =
                    data?.error?.message || 'Gemini API request failed'
                lastErrorStatus = response.status

                if (NON_RETRYABLE_STATUSES.has(response.status)) {
                    return new Response(lastErrorMessage, {
                        status: response.status,
                    })
                }
                continue
            }

            const rawText = data?.candidates?.[0]?.content?.parts
                ?.map((part) => part.text || '')
                .join('')

            if (!rawText) {
                console.error('Gemini returned no text:', data)
                lastErrorMessage = 'Gemini returned an empty response'
                lastErrorStatus = 502
                continue
            }

            let parsed
            try {
                parsed = JSON.parse(stripMarkdownFences(rawText))
            } catch {
                console.error('Gemini returned non-JSON text:', rawText)
                lastErrorMessage = 'Gemini returned an invalid JSON response'
                lastErrorStatus = 502
                continue
            }

            const { validQuestions } = validateAndFilterQuestions(
                parsed?.questions,
                avoidList
            )

            for (const question of validQuestions) {
                if (acceptedQuestions.length >= numQuestions) break
                acceptedQuestions.push(question)
            }
        }

        if (acceptedQuestions.length < numQuestions) {
            return new Response(lastErrorMessage, {
                status: lastErrorStatus,
            })
        }

        return new Response(
            JSON.stringify({
                questions: acceptedQuestions.slice(0, numQuestions),
            }),
            {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
            }
        )
    } catch (error) {
        console.error('Quiz generation failed:', error)

        return new Response('Quiz generation failed. Check the terminal.', {
            status: 500,
        })
    }
}
