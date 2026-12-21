/**
 * Short NPC talk lines from xAI. The key is passed in.
 * This file never reads a key from disk and never puts one in a response.
 */

const { completeStructured, createRateLimiter } = require('./imagine')
const { safeText } = require('./world')

const MODEL = 'grok-4.7'
const MAX_LINES = 3
const MAX_LINE = 80

const TALK_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    required: ['lines'],
    properties: {
        lines: {
            type: 'array',
            maxItems: MAX_LINES,
            items: { type: 'string', maxLength: MAX_LINE },
        },
    },
}

function buildTalkRequest(payload) {
    const source = payload && typeof payload === 'object' ? payload : {}
    const name = safeText(source.name, 18, 'Friend')
    const role = safeText(source.role, 28, 'neighbor')
    const idea = safeText(source.idea, 400, 'a quiet field')
    const memory = safeText(source.memory, 160, '')
    return {
        model: MODEL,
        reasoning_effort: 'low',
        temperature: 0.7,
        max_tokens: 500,
        messages: [
            {
                role: 'system',
                content: 'You write 1 to 3 short friendly spoken lines for a peaceful phone game. Each line is under 80 characters. Stay kind. No fighting, no romance, no secrets, no URLs.',
            },
            {
                role: 'user',
                content: 'Speaker: ' + name + ', ' + role + '. Place: ' + idea + (memory ? '. Memory: ' + memory : ''),
            },
        ],
        response_format: {
            type: 'json_schema',
            json_schema: {
                name: 'splash_talk',
                strict: true,
                schema: TALK_SCHEMA,
            },
        },
    }
}

function sanitizeLines(raw) {
    const source = raw && typeof raw === 'object' ? raw : {}
    const list = Array.isArray(source.lines) ? source.lines : []
    const lines = []
    for (let i = 0; i < list.length && lines.length < MAX_LINES; i++) {
        const line = safeText(list[i], MAX_LINE, '')
        if (line.length > 0) lines.push(line)
    }
    if (lines.length === 0) lines.push('The day is quiet.')
    return lines
}

function mockLines(payload) {
    const name = safeText(payload && payload.name, 18, 'Friend')
    return [name + ' smiles and waits.', 'The path is open.']
}

async function createTalkReply(payload, options) {
    const settings = options || {}
    const apiKey = typeof settings.apiKey === 'string' ? settings.apiKey.trim() : ''
    const limiter = settings.limiter
    const ip = settings.ip || 'unknown'
    if (limiter && !limiter.allow(ip)) {
        return { status: 429, body: { error: 'The creator is busy. Wait a moment and try again.' } }
    }
    const source = payload && typeof payload === 'object' ? payload : {}
    const npcId = typeof source.npcId === 'string' ? source.npcId.trim() : ''
    if (npcId.length === 0) {
        return { status: 400, body: { error: 'Tell me who to talk to.' } }
    }
    try {
        let raw
        const mock = apiKey.length === 0
        if (mock) raw = { lines: mockLines(source) }
        else {
            raw = await completeStructured(
                buildTalkRequest(source),
                apiKey,
                settings.fetchImpl,
                { timeoutMs: 10000 }
            )
        }
        return {
            status: 200,
            body: {
                npcId: npcId,
                lines: sanitizeLines(raw),
                mock: mock,
                model: MODEL,
            },
        }
    } catch (err) {
        const status = err && err.status ? err.status : 502
        const message = err && err.publicMessage
            ? err.publicMessage
            : 'The creator could not finish that. Try again.'
        return { status, body: { error: message } }
    }
}

module.exports = {
    MODEL,
    createRateLimiter,
    createTalkReply,
    sanitizeLines,
    buildTalkRequest,
}
