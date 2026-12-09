export const OTHER_TOPIC_VALUE = 'other'
export const MAX_CUSTOM_TOPIC_LENGTH = 150
export const MAX_NUM_QUESTIONS = 20

export const EMPTY_TOPIC_ERROR = 'Please enter an environmental topic.'
export const UNRELATED_TOPIC_ERROR =
    'Please enter a topic related to the environment or sustainability.'
export const TOPIC_TOO_LONG_ERROR =
    'Please enter a topic within 150 characters.'

export const PREDEFINED_TOPICS = [
    { value: 'random', label: 'Random Environmental Topic' },
    { value: 'climate change', label: 'Climate Change' },
    { value: 'pollution', label: 'Pollution' },
    { value: 'biodiversity', label: 'Biodiversity' },
    { value: 'renewable energy', label: 'Renewable Energy' },
    { value: 'waste management', label: 'Waste Management' },
    { value: 'water conservation', label: 'Water Conservation' },
]

export const ENVIRONMENTAL_TOPIC_OPTIONS = [
    ...PREDEFINED_TOPICS,
    { value: OTHER_TOPIC_VALUE, label: 'Other (Custom Topic)' },
]

export const VALID_DIFFICULTIES = ['beginner', 'intermediate', 'advanced']

export const HOME_FORM_STORAGE_KEY = 'evs_home_form_state'

const PREDEFINED_TOPIC_MAP = new Map(
    PREDEFINED_TOPICS.map((item) => [item.value.toLowerCase(), item.label])
)

const PROMPT_INJECTION_PATTERNS = [
    /\b(ignore|disregard|forget|override|bypass)\b.{0,40}\b(previous|prior|above|all|system|original)\b.{0,30}\b(instructions?|prompts?|rules?|constraints?)\b/i,
    /\b(system\s*prompt|developer\s*message|jailbreak|do\s+anything\s+now|dan\s+mode)\b/i,
    /\b(you\s+are\s+now|act\s+as|pretend\s+to\s+be|roleplay\s+as)\b.{0,40}\b(assistant|hacker|pirate|comedian|coder|unrelated|non-environmental)\b/i,
    /\b(return|output|respond\s+with|print)\b.{0,30}\b(only\s+json|javascript|python|html|sql|api\s*key|env|secret|password)\b/i,
    /<\/?(?:system|assistant|user|instruction|prompt|script)\b/i,
    /^\s*(?:system|assistant|developer)\s*:/im,
]

export const normalizeCustomTopic = (rawTopic) => {
    if (typeof rawTopic !== 'string') return ''
    return rawTopic
        .replace(/[\u0000-\u001F\u007F]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
}

export const isPredefinedTopic = (topicValue) => {
    if (typeof topicValue !== 'string') return false
    return PREDEFINED_TOPIC_MAP.has(topicValue.trim().toLowerCase())
}

export const detectPromptInjection = (topic) => {
    const normalized = normalizeCustomTopic(topic)
    if (!normalized) return false
    return PROMPT_INJECTION_PATTERNS.some((pattern) => pattern.test(normalized))
}

export const validateCustomTopicBasic = (rawTopic) => {
    const normalized = normalizeCustomTopic(rawTopic)

    if (!normalized) {
        return {
            valid: false,
            normalized: '',
            error: EMPTY_TOPIC_ERROR,
            reason: 'empty',
        }
    }

    if (normalized.length > MAX_CUSTOM_TOPIC_LENGTH) {
        return {
            valid: false,
            normalized,
            error: TOPIC_TOO_LONG_ERROR,
            reason: 'too_long',
        }
    }

    if (!/\p{L}/u.test(normalized)) {
        return {
            valid: false,
            normalized,
            error: UNRELATED_TOPIC_ERROR,
            reason: 'no_letters',
        }
    }

    if (detectPromptInjection(normalized)) {
        return {
            valid: false,
            normalized,
            error: UNRELATED_TOPIC_ERROR,
            reason: 'prompt_injection',
        }
    }

    return {
        valid: true,
        normalized,
        error: '',
        reason: '',
    }
}

export const resolveEffectiveTopic = (topic, customTopic = '') => {
    const normalizedTopic = normalizeCustomTopic(topic)

    if (normalizedTopic.toLowerCase() === OTHER_TOPIC_VALUE) {
        return normalizeCustomTopic(customTopic)
    }

    if (isPredefinedTopic(normalizedTopic)) {
        return normalizedTopic.toLowerCase()
    }

    return normalizedTopic
}

export const sanitizeTopicForPrompt = (topic) => {
    const normalized = normalizeCustomTopic(topic)
    return normalized.replace(/[`<>]/g, '').replace(/"/g, "'")
}

export const formatTopicLabel = (topic) => {
    const normalized = normalizeCustomTopic(topic)
    if (!normalized || normalized.toLowerCase() === OTHER_TOPIC_VALUE) {
        return ''
    }

    const predefinedLabel = PREDEFINED_TOPIC_MAP.get(normalized.toLowerCase())
    if (predefinedLabel) {
        return predefinedLabel
    }

    return normalized.charAt(0).toUpperCase() + normalized.slice(1)
}

export const normalizeQuestionText = (text) => {
    if (typeof text !== 'string') return ''
    return text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim()
}

export const validateGeneratedQuestions = (
    questions,
    expectedCount,
    previousQuestions = []
) => {
    if (!Array.isArray(questions)) {
        return { validQuestions: [], isComplete: false }
    }

    const seenQueries = new Set(
        (Array.isArray(previousQuestions) ? previousQuestions : [])
            .map(normalizeQuestionText)
            .filter(Boolean)
    )

    const validQuestions = []

    for (const item of questions) {
        if (!item || typeof item !== 'object') continue

        const query =
            typeof item.query === 'string' ? item.query.trim() : ''
        const explanation =
            typeof item.explanation === 'string' ? item.explanation.trim() : ''
        const rawChoices = Array.isArray(item.choices) ? item.choices : null

        if (!query || !explanation || !rawChoices || rawChoices.length !== 4) {
            continue
        }

        const choices = rawChoices.map((choice) =>
            typeof choice === 'string' ? choice.trim() : String(choice ?? '').trim()
        )
        if (choices.some((choice) => !choice)) continue

        const uniqueChoices = new Set(
            choices.map((choice) => choice.toLowerCase())
        )
        if (uniqueChoices.size !== 4) continue

        const parsedAnswer = Number(item.answer)
        if (!Number.isInteger(parsedAnswer) || parsedAnswer < 0 || parsedAnswer > 3) {
            continue
        }

        const normalizedQuery = normalizeQuestionText(query)
        if (!normalizedQuery || seenQueries.has(normalizedQuery)) {
            continue
        }

        seenQueries.add(normalizedQuery)
        validQuestions.push({
            query,
            choices,
            answer: parsedAnswer,
            explanation,
        })

        if (expectedCount && validQuestions.length >= expectedCount) {
            break
        }
    }

    return {
        validQuestions,
        isComplete: expectedCount
            ? validQuestions.length === expectedCount
            : validQuestions.length > 0,
    }
}
