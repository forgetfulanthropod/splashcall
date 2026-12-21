/**
 * Offline dialogue. Each archetype has a handwritten first-person bank.
 * Slots are only {name}, {place}, and {timeOfDay}. The same seed, person,
 * topic, and turn always pick the same line.
 */

const { fnv1a32, mulberry32 } = require('./rng')

const ARCHETYPES = ['keeper', 'guard', 'herbalist', 'trader', 'fisher', 'smith', 'bard', 'elder', 'child', 'wanderer']
const TOPICS = ['greeting', 'smalltalk', 'questOffer', 'questProgress', 'thanks', 'wary', 'refuse', 'gossip', 'trade']
const TIMES = ['at dawn', 'by noon', 'at dusk', 'by evening', 'in the morning']

const BANKS = {
    keeper: [
        'I am {name}, and I keep {place} tidy.',
        'I tend {place} {timeOfDay}, and the path stays kind.',
        'We keep {place} quiet for anyone who passes.',
        'I like the light here {timeOfDay}.',
        'Come sit. I have a moment {timeOfDay}.',
        'I swept the path, and {place} looks tidy.',
        'We share the shade when the day grows warm.',
        'I am glad you stopped. The day feels gentle.',
        'I watch {place}, and I do not swing first.',
        'Stay a while. I can spare a kind word.',
        'I hum while I work, and the grass stays calm.',
        'We saved a seat near {place} for a friend.',
        'I greet you {timeOfDay}, with nothing to fear.',
        'The flowers here know my hands by now.',
        'I will walk with you as far as {place}.',
        'We mind the path, and the path minds us.',
    ],
    guard: [
        'I am {name}. I watch {place} {timeOfDay}.',
        'We keep the road clear, and I stand my post.',
        'I see you. The path through {place} is open.',
        'I do not swing first. I only watch {timeOfDay}.',
        'Stand easy. I am here if trouble starts.',
        'We guard {place}, and friends may pass.',
        'I count the gates {timeOfDay}, then I rest.',
        'You may walk on. I have the watch.',
        'I keep my eyes on {place} and my hands down.',
        'We hold this spot so others can breathe.',
        'I nodded when I saw you. That is enough.',
        'Come closer if you mean peace. I am listening.',
        'I will not chase a kind traveler {timeOfDay}.',
        'My post is {place}. Yours is the open road.',
        'We stand together, and I speak plain.',
        'I sheathe nothing, yet I strike no one first.',
    ],
    herbalist: [
        'I am {name}. I gather leaves near {place}.',
        'I dry herbs {timeOfDay}, and the air smells sweet.',
        'We know which plants soothe and which only shine.',
        'Sit by {place}. I can spare a calm leaf.',
        'I talk to the mint, and it answers slowly.',
        'I like a quiet guest in the garden {timeOfDay}.',
        'I sorted roots today. My hands still smell green.',
        'We keep salves for friends, not for fights.',
        'I will show you {place} if you walk softly.',
        'Come smell this sprig. I picked it {timeOfDay}.',
        'I do not hurry a plant, and I will not hurry you.',
        'We share what grows. I ask only for care.',
        'I named this bloom after the rain last week.',
        'Rest here. I have water and a gentle tea.',
        'I tend {place} so the path smells like summer.',
        'My basket is light {timeOfDay}, and I am glad.',
    ],
    trader: [
        'I am {name}. I trade fair near {place}.',
        'I count my gems {timeOfDay}, then I smile.',
        'We can talk price, or we can just talk.',
        'I packed the cloth. {place} is my stop today.',
        'A fair swap beats a loud boast. I believe that.',
        'I will not cheat you. I like return customers.',
        'Sit. I have news and a little ribbon.',
        'We deal kindly {timeOfDay}, or not at all.',
        'I tapped my pack. The good things are still there.',
        'You look curious. I can show you one jar.',
        'I rest my feet at {place} between villages.',
        'My scales are honest. I keep them that way.',
        'We can share a bite if you are short on coin.',
        'I greet you {timeOfDay}. Business can wait.',
        'I like a quiet bargain and a clearer sky.',
        'Come back if you need string. I usually do.',
    ],
    fisher: [
        'I am {name}. I mend nets by {place}.',
        'I watch the water {timeOfDay} and I wait.',
        'We do not rush a river. I learned that young.',
        'The light on {place} is enough for me today.',
        'I baited one hook and then I sat still.',
        'Come see the reeds. I will not splash you.',
        'I row slowly {timeOfDay}, close to the bank.',
        'We share a catch when the day was kind.',
        'I squinted at the sky. Rain can wait.',
        'My line is slack, and I am fine with that.',
        'I know a calm pool past {place}.',
        'Sit on the creel. I do not need it yet.',
        'I hum to the current {timeOfDay}.',
        'We keep the dock tidy so no one slips.',
        'I will point the way if you are not in a hurry.',
        'The river tells me enough. I pass it on gently.',
    ],
    smith: [
        'I am {name}. I keep the tools by {place}.',
        'I banked the forge {timeOfDay}. It can rest.',
        'We make things that last, and I am proud of that.',
        'My hands are sooty, but I will still wave.',
        'I fitted a hinge today. It swings true.',
        'Come warm your hands. I have no quarrel.',
        'I quench the metal, then I listen to it cool.',
        'We share a bench near {place} after work.',
        'I do not swing at people. I swing at iron.',
        'The hammer is down {timeOfDay}. I can talk.',
        'I saved a nail for someone who asks kindly.',
        'Sit clear of the sparks. I swept most of them.',
        'I like a clean edge and a quieter evening.',
        'We mend what breaks. I would rather mend than boast.',
        'I will walk you to {place} when this cools.',
        'My apron is heavy, and my mood is light.',
    ],
    bard: [
        'I am {name}. I keep songs about {place}.',
        'I sing softer {timeOfDay}, so the birds can join.',
        'We trade stories, and I always have one more.',
        'I tuned the lute. It likes {place}.',
        'Sit. I will not make the song too long.',
        'I heard a kind tale and I want to pass it on.',
        'We clap for small good news {timeOfDay}.',
        'I rhymed your hello. I hope you do not mind.',
        'The verse can wait. I am glad you are here.',
        'I know a short tune about a quiet road.',
        'Come hum with me if you know the line.',
        'I saved the last chorus for {place}.',
        'We laugh {timeOfDay}, then we let the day go.',
        'I bow because I like the greeting, not the fuss.',
        'My pack is full of paper and a little bread.',
        'I will walk a verse with you as far as {place}.',
    ],
    elder: [
        'I am {name}. I remember {place} {timeOfDay}.',
        'We kept these names so the paths would not fade.',
        'I speak slowly. The story is not in a hurry.',
        'Sit with me. I have time {timeOfDay}.',
        'I can point to {place} if you listen once.',
        'I trust the old stones. They remember who was kind.',
        'I do not scold a guest who walks in peace.',
        'We remember the quiet years, and I like them.',
        'I saved a saying. It fits a day like this.',
        'Come closer. My voice is soft {timeOfDay}.',
        'I taught the path to anyone who asked gently.',
        'Rest your pack. I will keep an eye on {place}.',
        'I count blessings, not slights. It keeps me even.',
        'We owe the grove a little care, and I give it.',
        'I will tell you one true thing, then I will rest.',
        'My memory is long, and my welcome is simple.',
    ],
    child: [
        'I am {name}! I found a smooth stone {timeOfDay}.',
        'We can play a short game by {place}.',
        'I counted clouds, and I lost count on purpose.',
        'Look, I can hop. I practiced {timeOfDay}.',
        'I hid a pebble near {place}. Want to see?',
        'Do not tell. I saved the best stick for sharing.',
        'I asked three questions already. I have one more.',
        'We race to the bush, and I might let you win.',
        'I like {place} because the bugs are funny.',
        'Sit low so I can show you this shell.',
        'I was brave {timeOfDay}, and also a little shy.',
        'My friend said hello. I can say it too.',
        'I will not poke you. I only poke puddles.',
        'We made a tiny fort. I can give you the tour.',
        'I know where the frogs sit past {place}.',
        'Come on. I saved you a turn {timeOfDay}.',
    ],
    wanderer: [
        'I am {name}. I follow the road past {place}.',
        'I walk {timeOfDay}, and I stop for a kind face.',
        'We share directions. I give them for free.',
        'My map is creased, but {place} is still on it.',
        'I slept rough and woke glad {timeOfDay}.',
        'The next hill is gentle. I can point.',
        'I do not stay long, yet I like a hello.',
        'We meet on roads like this more than in houses.',
        'I checked the horizon. Nothing unkind is coming.',
        'Sit if you want. I have a spare crust.',
        'I know a ford beyond {place} when the water is low.',
        'My cloak is dusty. My news is better.',
        'I greet you {timeOfDay}, then I will walk on.',
        'We travelers keep the peace. I mean that.',
        'I can walk with you as far as {place}.',
        'The road stays open, and so do I.',
    ],
}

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

function lintLine(line, archetype) {
    const text = typeof line === 'string' ? line : ''
    const who = archetypeOf(archetype)
    if (text.indexOf('{') >= 0 || text.indexOf('}') >= 0) return 'brace'
    if (text.toLowerCase().indexOf('at sun') >= 0) return 'at sun'
    if (/\b(the|a|an)\s+\1\b/i.test(text)) return 'article'
    if (/\bthe\s+[a-z]+\s+[a-z]+s\s+the\s+[a-z]+/i.test(text)) return 'narration'
    if (new RegExp('\\bthis\\s+' + who + '\\b', 'i').test(text)) return 'this archetype'
    if (new RegExp('\\bthe\\s+' + who + '\\b', 'i').test(text)) return 'the archetype'
    if (!/\b(I|we|me|my|our)\b/i.test(text)) return 'person'
    if (!acceptable(text)) return 'bounds'
    return ''
}

function bankFor(archetype) {
    const key = archetypeOf(archetype)
    const list = BANKS[key]
    return list != null ? list : BANKS.keeper
}

function talkRand(seed, npcId, turn, topic) {
    const mixed = ((Number(seed) >>> 0) ^ fnv1a32(String(npcId == null ? '' : npcId)) ^ fnv1a32('topic:' + topic) ^ (Number(turn) >>> 0)) >>> 0
    return mulberry32(mixed || 1)
}

function firstText() {
    for (let i = 0; i < arguments.length; i++) {
        const value = arguments[i]
        if (typeof value !== 'string') continue
        const text = value.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim()
        if (text.length > 0) return text
    }
    return ''
}

function slotMap(npc, ctx, rand) {
    const context = ctx && typeof ctx === 'object' ? ctx : {}
    const who = npc && typeof npc === 'object' ? npc : {}
    const time = firstText(context.timeOfDay, TIMES[Math.floor(rand() * TIMES.length)])
    return {
        name: firstText(context.name, who.name, 'Friend'),
        place: firstText(context.place, context.landmark, 'the grove'),
        timeOfDay: time.length > 0 ? time : 'at dawn',
    }
}

function fill(template, slots) {
    const text = String(template).replace(/\{([a-zA-Z0-9.]+)\}/g, function (_match, key) {
        const value = slots[key]
        if (typeof value !== 'string' || value.length === 0 || value.indexOf('{') >= 0) return 'friend'
        return value
    })
    return text.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim()
}

function shuffledPick(seed, archetype, topic, index, turn, length) {
    const mixed = fnv1a32(String(seed >>> 0) + ':' + archetype + ':' + topic) || 1
    const rand = mulberry32(mixed)
    const order = []
    for (let i = 0; i < length; i++) order.push(i)
    for (let i = length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1))
        const swap = order[i]
        order[i] = order[j]
        order[j] = swap
    }
    const slot = ((Math.max(0, index) % length) + (Math.max(0, turn) % length)) % length
    return order[slot]
}

function speakLine(npc, topic, seed, turn, slots) {
    const who = npc && typeof npc === 'object' ? npc : { id: 'npc-friend', archetype: 'keeper', name: 'Friend' }
    const archetype = archetypeOf(who.archetype)
    const safeTopic = TOPICS.indexOf(topic) >= 0 ? topic : 'greeting'
    const numericTurn = Number.isFinite(Number(turn)) ? Math.max(0, Math.floor(Number(turn))) : 0
    const numericSeed = Number(seed) >>> 0 || 1
    const castIndex = Number.isFinite(Number(who.index)) ? Math.max(0, Math.floor(Number(who.index))) : 0
    const rand = talkRand(numericSeed, who.id, numericTurn, safeTopic)
    const bank = bankFor(archetype)
    const index = shuffledPick(numericSeed, archetype, safeTopic, castIndex, numericTurn, bank.length)
    const filled = fill(bank[index], slotMap(who, Object.assign({}, slots, { name: who.name }), rand))
    if (lintLine(filled, archetype) === '' && acceptable(filled)) return filled
    const plain = 'I am ' + firstText(who.name, 'a friend') + ', and I wish you a quiet day.'
    return acceptable(plain) ? plain : 'I wish you a quiet and kindly day.'
}

function tradeChoices(ctx) {
    const context = ctx && typeof ctx === 'object' ? ctx : {}
    const stock = Array.isArray(context.stock) ? context.stock : []
    const gems = Math.max(0, Math.round(Number(context.gems) || 0))
    const buys = []
    for (let i = 0; i < stock.length && buys.length < 2; i++) {
        const row = stock[i]
        if (row == null || typeof row.id !== 'string') continue
        const price = Math.max(0, Math.round(Number(row.price) || 0))
        const name = typeof row.name === 'string' && row.name.length > 0 ? row.name : row.id
        buys.push({
            label: 'Buy ' + name + ' (' + price + ')',
            kind: 'buy',
            ref: row.id,
            price: price,
            gems: gems,
        })
    }
    return buys
}

function choiceList(ctx) {
    const context = ctx && typeof ctx === 'object' ? ctx : {}
    const trade = tradeChoices(context)
    const quests = []
    if (context.giveQuest && context.giveItem) {
        quests.push({
            label: '★ Give ' + String(context.giveItem),
            kind: 'give',
            ref: String(context.giveQuest),
        })
    } else if (context.turnInQuest) {
        quests.push({
            label: '★ Hand in ' + String(context.turnInTitle || 'the job'),
            kind: 'turnIn',
            ref: String(context.turnInQuest),
        })
    }
    if (context.offerQuest) {
        quests.push({
            label: '★ ' + String(context.offerTitle || 'A small job'),
            kind: 'accept',
            ref: String(context.offerQuest),
        })
    }
    if (context.offerQuestB) {
        quests.push({
            label: '★ ' + String(context.offerTitleB || 'Another job'),
            kind: 'accept',
            ref: String(context.offerQuestB),
        })
    }
    if (trade.length > 0 || quests.length > 0) {
        return trade.concat(quests).concat([
            { label: 'How is the day?', kind: 'ask', ref: 'smalltalk' },
            { label: 'Bye', kind: 'bye', ref: '' },
        ]).slice(0, 4)
    }
    return [
        { label: 'How is the day?', kind: 'ask', ref: 'smalltalk' },
        { label: 'Any news?', kind: 'ask', ref: 'gossip' },
        { label: 'What are you doing?', kind: 'ask', ref: 'questProgress' },
        { label: 'Bye', kind: 'bye', ref: '' },
    ]
}

function startTurn(npc, ctx) {
    const context = ctx && typeof ctx === 'object' ? ctx : {}
    const turn = Number.isFinite(Number(context.turn)) ? Math.max(0, Math.floor(Number(context.turn))) : 0
    const topic = TOPICS.indexOf(context.topic) >= 0 ? context.topic : 'greeting'
    const seed = Number(context.seed) >>> 0 || 1
    const who = npc && typeof npc === 'object' ? npc : { id: 'npc-friend', archetype: 'keeper', name: 'Friend' }
    if (context.disposition === 'wary' || context.disposition === 'hostile') {
        const wary = [
            { label: 'I am sorry.', kind: 'apologize', ref: 'apologize' },
        ]
        if (context.giveQuest && context.giveItem) {
            wary.unshift({
                label: '★ Give ' + String(context.giveItem),
                kind: 'give',
                ref: String(context.giveQuest),
            })
        }
        wary.push({ label: 'Bye', kind: 'bye', ref: '' })
        return {
            line: 'I\'d rather not talk right now.',
            choices: wary,
            effects: [],
            topic: 'wary',
            turn: turn,
            closed: false,
        }
    }
    const line = context.offerLine && String(context.offerLine).length > 0
        ? String(context.offerLine)
        : speakLine(who, topic, seed, turn, context)
    return {
        line: line,
        choices: choiceList(context),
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
    if (choice.kind === 'apologize') {
        return {
            line: 'Thank you. I can talk now.',
            choices: choiceList(),
            effects: [{ type: 'apologize', npcId: npc && npc.id ? npc.id : '' }],
            topic: 'greeting',
            turn: current.turn,
            closed: false,
        }
    }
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
    if (choice.kind === 'buy') {
        const price = Math.max(0, Math.round(Number(choice.price) || 0))
        const gems = Math.max(0, Math.round(Number(ctx && ctx.gems) || 0))
        if (gems < price) {
            return {
                line: 'I need more gems before I can sell that.',
                choices: choiceList(ctx),
                effects: [],
                topic: 'refuse',
                turn: current.turn,
                closed: false,
            }
        }
        return {
            line: 'A fair trade. The piece is yours.',
            choices: choiceList(ctx),
            effects: [{ type: 'buy', npcId: npc && npc.id ? npc.id : '', itemId: choice.ref, price: price }],
            topic: 'trade',
            turn: current.turn,
            closed: false,
        }
    }
    if (choice.kind === 'accept' || choice.kind === 'give' || choice.kind === 'turnIn') {
        const effect = { type: choice.kind, npcId: npc && npc.id ? npc.id : '', questId: choice.ref }
        const line = choice.kind === 'accept'
            ? 'Thank you. I will mark it for you.'
            : choice.kind === 'give'
                ? 'I will take that. Thank you.'
                : 'That finishes it. Thank you.'
        return {
            line: line,
            choices: choiceList(Object.assign({}, ctx, { offerQuest: '', turnInQuest: '', giveQuest: '' })),
            effects: [effect],
            topic: choice.kind === 'accept' ? 'questOffer' : 'thanks',
            turn: current.turn,
            closed: false,
        }
    }
    const topic = TOPICS.indexOf(choice.ref) >= 0 ? choice.ref : 'smalltalk'
    return startTurn(npc, Object.assign({}, ctx, { turn: current.turn + 1, topic: topic }))
}

module.exports = {
    ARCHETYPES,
    TOPICS,
    TIMES,
    acceptable,
    lintLine,
    bankFor,
    speakLine,
    startTurn,
    choose,
}
