const LAST_QUIZ_SETTINGS_KEY = 'evs_last_quiz_settings'
const PREVIOUS_QUESTIONS_KEY = 'evs_previous_questions'
const PENDING_RETAKE_KEY = 'evs_pending_retake_quiz'
const MAX_STORED_PREVIOUS_QUESTIONS = 50

const STOPWORDS = new Set([
    'the',
    'is',
    'are',
    'was',
    'were',
    'a',
    'an',
    'of',
    'in',
    'on',
    'at',
    'to',
    'for',
    'with',
    'by',
    'from',
    'what',
    'which',
    'who',
    'how',
    'why',
    'when',
    'where',
    'following',
    'does',
    'do',
    'did',
    'can',
    'could',
    'should',
    'would',
    'be',
    'been',
    'that',
    'this',
    'these',
    'those',
    'or',
    'and',
    'as',
    'it',
    'its',
])

export const normalizeQuestionText = (text) => {
    if (typeof text !== 'string') return ''
    return text
        .toLowerCase()
        .replace(/[^\w\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
}

const getContentTokens = (text) => {
    const normalized = normalizeQuestionText(text)
    if (!normalized) return []
    return normalized
        .split(' ')
        .filter((token) => token.length > 0 && !STOPWORDS.has(token))
}

export const areQuestionsSimilar = (firstText, secondText) => {
    const normA = normalizeQuestionText(firstText)
    const normB = normalizeQuestionText(secondText)

    if (!normA || !normB) return false
    if (normA === normB) return true

    if (
        normA.length >= 25 &&
        normB.length >= 25 &&
        (normA.includes(normB) || normB.includes(normA))
    ) {
        return true
    }

    const tokensA = new Set(getContentTokens(normA))
    const tokensB = new Set(getContentTokens(normB))

    if (tokensA.size < 4 || tokensB.size < 4) {
        return false
    }

    let intersectionCount = 0
    for (const token of tokensA) {
        if (tokensB.has(token)) {
            intersectionCount += 1
        }
    }

    const unionCount = tokensA.size + tokensB.size - intersectionCount
    return unionCount > 0 && intersectionCount / unionCount >= 0.75
}

export const validateAndFilterQuestions = (
    questions,
    previousQuestions = []
) => {
    if (!Array.isArray(questions)) {
        return { validQuestions: [], rejectedCount: 0 }
    }

    const validQuestions = []
    const comparisonPool = Array.isArray(previousQuestions)
        ? previousQuestions.filter(
              (q) => typeof q === 'string' && q.trim().length > 0
          )
        : []

    let rejectedCount = 0

    for (const item of questions) {
        if (!item || typeof item !== 'object') {
            rejectedCount += 1
            continue
        }

        const query = typeof item.query === 'string' ? item.query.trim() : ''
        const explanation =
            typeof item.explanation === 'string' ? item.explanation.trim() : ''
        const answer = Number(item.answer)
        const choices = Array.isArray(item.choices)
            ? item.choices.map((choice) =>
                  typeof choice === 'string' ? choice.trim() : ''
              )
            : []

        const hasValidChoices =
            choices.length === 4 &&
            choices.every((choice) => choice.length > 0) &&
            new Set(choices.map((choice) => choice.toLowerCase())).size === 4

        const hasValidAnswer =
            Number.isInteger(answer) && answer >= 0 && answer <= 3

        if (!query || !explanation || !hasValidChoices || !hasValidAnswer) {
            rejectedCount += 1
            continue
        }

        const isDuplicate = comparisonPool.some((existingQuery) =>
            areQuestionsSimilar(query, existingQuery)
        )

        if (isDuplicate) {
            rejectedCount += 1
            continue
        }

        comparisonPool.push(query)
        validQuestions.push({
            query,
            choices,
            answer,
            explanation,
        })
    }

    return { validQuestions, rejectedCount }
}

export const hasValidQuizSettings = (settings) => {
    if (!settings || typeof settings !== 'object') return false
    const topic = typeof settings.topic === 'string' ? settings.topic.trim() : ''
    const difficulty =
        typeof settings.difficulty === 'string' ? settings.difficulty.trim() : ''
    const numQuestions = Number(settings.numQuestions)

    return (
        topic.length > 0 &&
        difficulty.length > 0 &&
        Number.isInteger(numQuestions) &&
        numQuestions >= 1 &&
        numQuestions <= 50
    )
}

export const areSameQuizSettings = (a, b) => {
    if (!hasValidQuizSettings(a) || !hasValidQuizSettings(b)) return false
    return (
        (a.language || 'environmental science') ===
            (b.language || 'environmental science') &&
        a.difficulty === b.difficulty &&
        a.topic === b.topic &&
        Number(a.numQuestions) === Number(b.numQuestions)
    )
}

const canUseSessionStorage = () => {
    return typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined'
}

export const getStoredQuizContext = () => {
    if (!canUseSessionStorage()) {
        return { settings: null, previousQuestions: [] }
    }

    try {
        const rawSettings = window.sessionStorage.getItem(LAST_QUIZ_SETTINGS_KEY)
        const rawQuestions = window.sessionStorage.getItem(PREVIOUS_QUESTIONS_KEY)

        const parsedSettings = rawSettings ? JSON.parse(rawSettings) : null
        const parsedQuestions = rawQuestions ? JSON.parse(rawQuestions) : []

        return {
            settings: hasValidQuizSettings(parsedSettings) ? parsedSettings : null,
            previousQuestions: Array.isArray(parsedQuestions)
                ? parsedQuestions.filter(
                      (q) => typeof q === 'string' && q.trim().length > 0
                  )
                : [],
        }
    } catch {
        return { settings: null, previousQuestions: [] }
    }
}

export const saveCompletedQuizContext = (settings, questionQueries = []) => {
    if (!canUseSessionStorage() || !hasValidQuizSettings(settings)) return

    const normalizedSettings = {
        language: settings.language || 'environmental science',
        difficulty: settings.difficulty,
        topic: settings.topic,
        numQuestions: Number(settings.numQuestions),
    }

    const incomingQueries = Array.isArray(questionQueries)
        ? questionQueries
              .filter((q) => typeof q === 'string' && q.trim().length > 0)
              .map((q) => q.trim())
        : []

    try {
        const { settings: existingSettings, previousQuestions: existingQuestions } =
            getStoredQuizContext()

        const baseQuestions = areSameQuizSettings(
            existingSettings,
            normalizedSettings
        )
            ? existingQuestions
            : []

        const merged = [...baseQuestions]
        for (const query of incomingQueries) {
            if (!merged.some((item) => areQuestionsSimilar(item, query))) {
                merged.push(query)
            }
        }

        const bounded = merged.slice(-MAX_STORED_PREVIOUS_QUESTIONS)

        window.sessionStorage.setItem(
            LAST_QUIZ_SETTINGS_KEY,
            JSON.stringify(normalizedSettings)
        )
        window.sessionStorage.setItem(
            PREVIOUS_QUESTIONS_KEY,
            JSON.stringify(bounded)
        )
    } catch {
        // Ignore storage quota or private browsing errors
    }
}

export const savePendingRetakeQuiz = (attemptId, settings, questions) => {
    if (!canUseSessionStorage()) return

    try {
        window.sessionStorage.setItem(
            PENDING_RETAKE_KEY,
            JSON.stringify({
                attemptId,
                settings,
                questions,
            })
        )
    } catch {
        // Ignore storage quota or private browsing errors
    }
}

export const consumePendingRetakeQuiz = (attemptId, expectedSettings) => {
    if (!canUseSessionStorage() || !attemptId) return null

    try {
        const raw = window.sessionStorage.getItem(PENDING_RETAKE_KEY)
        if (!raw) return null

        const parsed = JSON.parse(raw)
        if (
            !parsed ||
            parsed.attemptId !== attemptId ||
            !areSameQuizSettings(parsed.settings, expectedSettings)
        ) {
            return null
        }

        window.sessionStorage.removeItem(PENDING_RETAKE_KEY)

        const { validQuestions } = validateAndFilterQuestions(parsed.questions, [])
        if (validQuestions.length !== Number(expectedSettings.numQuestions)) {
            return null
        }

        return validQuestions
    } catch {
        return null
    }
}
