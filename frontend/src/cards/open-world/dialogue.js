/**
 * Offline dialogue. Templates cover every archetype and topic.
 * Smalltalk first tries an order-2 word chain, then a plain template.
 * A line is kept only when it is 4–16 words, at most 160 characters,
 * and free of unfilled slots. The same seed, person, and turn repeat.
 */

const { fnv1a32, mulberry32 } = require('./rng')

const ARCHETYPES = ['keeper', 'guard', 'herbalist', 'trader', 'fisher', 'smith', 'bard', 'elder', 'child', 'wanderer']
const TOPICS = ['greeting', 'smalltalk', 'questOffer', 'questProgress', 'thanks', 'wary', 'refuse', 'gossip']

const PLAIN = {
    keeper: 'The grove is quiet and the day is kind.',
    guard: 'I keep the path and I do not swing.',
    herbalist: 'The plants are calm and so am I.',
    trader: 'Fair prices today and a quiet smile.',
    fisher: 'The water is calm and the day is kind.',
    smith: 'The forge is warm and the tools are ready.',
    bard: 'I know a short story if you want one.',
    elder: 'I remember this place and it remembers us.',
    child: 'Want to see something neat by the path?',
    wanderer: 'The road ahead is open and very quiet.',
}

const VERBS = {
    keeper: ['sweeps', 'waters', 'greets', 'mends', 'tends', 'opens'],
    guard: ['patrols', 'watches', 'guards', 'checks', 'walks', 'marks'],
    herbalist: ['gathers', 'plants', 'dries', 'sorts', 'names', 'waters'],
    trader: ['counts', 'trades', 'weighs', 'packs', 'sells', 'shows'],
    fisher: ['baits', 'casts', 'mends', 'rows', 'hauls', 'watches'],
    smith: ['hammers', 'quenches', 'fits', 'sharpens', 'forges', 'lifts'],
    bard: ['sings', 'tells', 'rhymes', 'strums', 'recalls', 'shares'],
    elder: ['remembers', 'names', 'blesses', 'warns', 'teaches', 'rests'],
    child: ['chases', 'finds', 'hides', 'tosses', 'counts', 'follows'],
    wanderer: ['walks', 'seeks', 'maps', 'follows', 'greets', 'passes'],
}

const OBJECTS = {
    keeper: ['path', 'flowers', 'gate', 'bench', 'grove', 'hedge'],
    guard: ['lane', 'gate', 'bridge', 'post', 'wall', 'road'],
    herbalist: ['mint', 'sage', 'bloom', 'root', 'leaf', 'pod'],
    trader: ['gems', 'packs', 'coins', 'spools', 'jars', 'cloth'],
    fisher: ['nets', 'lines', 'boats', 'reeds', 'hooks', 'creel'],
    smith: ['blades', 'tongs', 'rivets', 'helms', 'nails', 'bellows'],
    bard: ['songs', 'tales', 'tunes', 'verses', 'jokes', 'lutes'],
    elder: ['names', 'paths', 'stones', 'years', 'maps', 'oaths'],
    child: ['pebbles', 'kites', 'balls', 'frogs', 'shells', 'sticks'],
    wanderer: ['roads', 'signs', 'camps', 'hills', 'fords', 'miles'],
}

const TIMES = ['dawn', 'noon', 'dusk', 'rain', 'sun', 'peace']

const CORPUS = {}
const CHAINS = {}

function archetypeOf(value) {
    return ARCHETYPES.indexOf(value) >= 0 ? value : 'keeper'
}

function wordCount(line) {
    if (typeof line !== 'string' || line.length === 0) return 0
    return line.split(/\s+/).filter(function (word) { return word.length > 0 }).length
}

function acceptable(line) {
    if (typeof line !== 'string') return false
    if (line.indexOf('{') >= 0) return false
    if (line.length === 0 || line.length > 160) return false
    const count = wordCount(line)
    return count >= 4 && count <= 16
}

function markovAccept(line, corpus) {
    if (!acceptable(line)) return false
    const list = Array.isArray(corpus) ? corpus : []
    for (let i = 0; i < list.length; i++) {
        if (list[i] === line) return false
    }
    return true
}

function buildCorpus(archetype) {
    const verbs = VERBS[archetype]
    const objects = OBJECTS[archetype]
    const out = []
    const seen = {}
    for (let n = 0; out.length < 36 && n < 500; n++) {
        const v = n % verbs.length
        const o = Math.floor(n / verbs.length) % objects.length
        const t = (n * 5 + Math.floor(n / 7)) % TIMES.length
        const key = v + ':' + o + ':' + t
        if (seen[key] === true) continue
        seen[key] = true
        out.push('The ' + archetype + ' ' + verbs[v] + ' the ' + objects[o] + ' at ' + TIMES[t] + '.')
    }
    return out
}

function corpusFor(archetype) {
    const key = archetypeOf(archetype)
    if (CORPUS[key] == null) CORPUS[key] = buildCorpus(key)
    return CORPUS[key]
}

function buildChain(sentences) {
    const starts = []
    const next = {}
    for (let s = 0; s < sentences.length; s++) {
        const words = sentences[s].split(/\s+/).filter(function (word) { return word.length > 0 })
        if (words.length < 2) continue
        starts.push([words[0], words[1]])
        for (let i = 0; i < words.length - 2; i++) {
            const key = words[i] + '\0' + words[i + 1]
            if (next[key] == null) next[key] = []
            next[key].push(words[i + 2])
        }
        const endKey = words[words.length - 2] + '\0' + words[words.length - 1]
        if (next[endKey] == null) next[endKey] = []
        next[endKey].push(null)
    }
    return { starts: starts, next: next }
}

function chainFor(archetype) {
    const key = archetypeOf(archetype)
    if (CHAINS[key] == null) CHAINS[key] = buildChain(corpusFor(key))
    return CHAINS[key]
}

function walkChain(chain, rand) {
    if (chain.starts.length === 0) return ''
    const start = chain.starts[Math.floor(rand() * chain.starts.length)]
    const words = [start[0], start[1]]
    let guard = 0
    while (words.length < 16 && guard < 24) {
        guard += 1
        const key = words[words.length - 2] + '\0' + words[words.length - 1]
        const list = chain.next[key]
        if (list == null || list.length === 0) break
        const pick = list[Math.floor(rand() * list.length)]
        if (pick == null) break
        words.push(pick)
    }
    return words.join(' ')
}

function talkRand(seed, npcId, turn) {
    const mixed = ((Number(seed) >>> 0) ^ fnv1a32(String(npcId == null ? '' : npcId)) ^ (Number(turn) >>> 0)) >>> 0
    return mulberry32(mixed || 1)
}

function templateRand(seed, npcId, turn, topic) {
    const mixed = ((Number(seed) >>> 0) ^ fnv1a32(String(npcId == null ? '' : npcId)) ^ fnv1a32('topic:' + topic) ^ (Number(turn) >>> 0)) >>> 0
    return mulberry32(mixed || 1)
}

function templatesFor(archetype) {
    const who = archetypeOf(archetype)
    return {
        greeting: [
            'Morning, {playerTitle}. The {landmark} looks lovely today.',
            'Hello, {playerTitle}. The ' + who + ' kept your path clear.',
            'Good day, {playerTitle}. I am glad you stopped by.',
            'Welcome, {playerTitle}. Rest here beside the {landmark}.',
            'Well met, {playerTitle}. This ' + who + ' offers a quiet hello.',
        ],
        smalltalk: [
            'The day feels gentle here, {playerTitle}.',
            'I like the quiet around the {landmark}.',
            'This ' + who + ' enjoys a slow and kindly hour.',
            'Nothing urgent stirs by the {landmark} today.',
            'We can talk a little, then you may wander.',
        ],
        questOffer: [
            '{friend} left {item.plural} by the {landmark}.',
            'Could you find {n} {item.plural} for {friend}?',
            'A small favor waits near the {landmark}.',
            'The ' + who + ' saved a task for a kind traveler.',
            '{friend} hopes you can carry {item.plural} today.',
        ],
        questProgress: [
            'I am still working near the {landmark}.',
            'The task is going fine, {playerTitle}.',
            '{friend} will be glad when this is done.',
            'This ' + who + ' is halfway through the day.',
            'Come back after you see the {landmark}.',
        ],
        thanks: [
            'Thank you, {playerTitle}. You have a kind heart.',
            'You found {pet}. You are wonderful today.',
            '{friend} will smile when I tell them.',
            'This ' + who + ' is grateful for your help.',
            'That was generous and I will remember it.',
        ],
        wary: [
            'I saw what you did to {victim}. Keep some distance.',
            'Stay back, {playerTitle}. I am watching you.',
            'The ' + who + ' does not trust that swing.',
            'Give {friend} some room and lower your hands.',
            'I will talk, but I will not come closer.',
        ],
        refuse: [
            'I would rather not talk right now.',
            'Please leave the {landmark} for a while.',
            'Not today, {playerTitle}. I need some quiet.',
            'The ' + who + ' will speak when the hurt cools.',
            'Come back later and I may answer you.',
        ],
        gossip: [
            'I heard {friend} was kind by the {landmark}.',
            'Word is the {landmark} looks bright today.',
            '{catchphrase}',
            'This ' + who + ' heard a gentle story about {friend}.',
            'People say {friend} shares {item.plural} freely.',
        ],
    }
}

function firstText() {
    for (let i = 0; i < arguments.length; i++) {
        const value = arguments[i]
        if (typeof value !== 'string') continue
        const text = value.replace(/\{/g, '').replace(/\s+/g, ' ').trim()
        if (text.length > 0) return text
    }
    return ''
}

function slotMap(npc, ctx) {
    const context = ctx && typeof ctx === 'object' ? ctx : {}
    const who = npc && typeof npc === 'object' ? npc : {}
    const voice = who.voice && typeof who.voice === 'object' ? who.voice : {}
    return {
        playerTitle: firstText(context.playerTitle, 'traveler'),
        landmark: firstText(context.landmark, 'grove'),
        friend: firstText(context.friend, 'Bram'),
        item: firstText(context.item, 'berries'),
        'item.plural': firstText(context.itemPlural, context.item, 'berries'),
        n: firstText(context.n, 'three'),
        catchphrase: firstText(context.catchphrase, voice.catchphrase, 'The grove keeps us.'),
        pet: firstText(context.pet, 'the lamb'),
        victim: firstText(context.victim, 'someone'),
        name: firstText(who.name, 'Friend'),
        role: firstText(who.role, 'neighbor'),
    }
}

function fill(template, slots) {
    const text = String(template).replace(/\{([a-zA-Z0-9.]+)\}/g, function (_match, key) {
        const value = slots[key]
        if (typeof value !== 'string' || value.length === 0 || value.indexOf('{') >= 0) return 'friend'
        return value
    })
    return text.replace(/\{/g, '').replace(/\s+/g, ' ').trim()
}

function plainLine(archetype) {
    return PLAIN[archetypeOf(archetype)]
}

function templateLine(npc, topic, seed, turn, slots) {
    const archetype = archetypeOf(npc && npc.archetype)
    const safeTopic = TOPICS.indexOf(topic) >= 0 ? topic : 'greeting'
    const list = templatesFor(archetype)[safeTopic]
    const rand = templateRand(seed, npc && npc.id, turn, safeTopic)
    const index = Math.floor(rand() * list.length)
    const filled = fill(list[index], slots)
    if (acceptable(filled)) return filled
    return plainLine(archetype)
}

function speakLine(npc, topic, seed, turn, slots) {
    const who = npc && typeof npc === 'object' ? npc : { id: 'npc-friend', archetype: 'keeper' }
    const archetype = archetypeOf(who.archetype)
    const safeTopic = TOPICS.indexOf(topic) >= 0 ? topic : 'greeting'
    const filledSlots = slots || slotMap(who, {})
    const numericTurn = Number.isFinite(Number(turn)) ? Math.max(0, Math.floor(Number(turn))) : 0
    if (safeTopic === 'smalltalk') {
        const rand = talkRand(seed, who.id, numericTurn)
        const corpus = corpusFor(archetype)
        const chain = chainFor(archetype)
        for (let attempt = 0; attempt < 5; attempt++) {
            const line = walkChain(chain, rand)
            if (markovAccept(line, corpus)) return line
        }
    }
    const line = templateLine(who, safeTopic, seed, numericTurn, filledSlots)
    return acceptable(line) ? line : plainLine(archetype)
}

function choiceList(npc) {
    const archetype = npc && npc.archetype
    let third = 'What are you doing?'
    if (archetype === 'trader') third = 'What is for sale?'
    else if (archetype === 'child') third = 'Want to play?'
    return [
        { label: 'How is the day?', kind: 'ask', ref: 'smalltalk' },
        { label: 'Any news?', kind: 'ask', ref: 'gossip' },
        { label: third, kind: 'ask', ref: 'questProgress' },
        { label: 'Bye', kind: 'bye', ref: '' },
    ]
}

function startTurn(npc, ctx) {
    const context = ctx && typeof ctx === 'object' ? ctx : {}
    const turn = Number.isFinite(Number(context.turn)) ? Math.max(0, Math.floor(Number(context.turn))) : 0
    const topic = TOPICS.indexOf(context.topic) >= 0 ? context.topic : 'greeting'
    const seed = Number(context.seed) >>> 0 || 1
    const who = npc && typeof npc === 'object' ? npc : { id: 'npc-friend', archetype: 'keeper', name: 'Friend' }
    const line = speakLine(who, topic, seed, turn, slotMap(who, context))
    return {
        line: line,
        choices: choiceList(who),
        effects: [],
        topic: topic,
        turn: turn,
        closed: false,
    }
}

function choose(npc, ctx, index) {
    const current = startTurn(npc, ctx)
    const choice = current.choices[index]
    if (choice == null) return current
    if (choice.kind === 'bye') {
        return {
            line: current.line,
            choices: current.choices,
            effects: [],
            topic: current.topic,
            turn: current.turn,
            closed: true,
        }
    }
    const topic = TOPICS.indexOf(choice.ref) >= 0 ? choice.ref : 'smalltalk'
    return startTurn(npc, Object.assign({}, ctx, { turn: current.turn + 1, topic: topic }))
}

module.exports = {
    ARCHETYPES,
    TOPICS,
    acceptable,
    corpusFor,
    markovAccept,
    speakLine,
    startTurn,
    choose,
}
