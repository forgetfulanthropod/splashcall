/**
 * Faust-inspired chest stories. Pure data and helpers so Node tests can
 * pick a vignette, walk the beats, and check the Everyone rating.
 * Motifs come from Goethe's Faust: the midnight study, the Earth-Spirit,
 * the wager of the fleeting moment, the garden lantern, and the brass
 * astrolabe. No gore, no profanity, no horror.
 */

const BANNED = [
    'blood', 'gore', 'kill', 'murder', 'death', 'dead', ' corpse', 'damn',
    'hellfire', 'devil worship', 'suicide', 'torture',
]

const FAUST_CHEST_STORIES = [
    {
        id: 'study-midnight',
        title: 'The Study at Midnight',
        epigraph: 'Here I stand, poor fool, no wiser than before.',
        biomes: ['meadow', 'grove', 'village'],
        beats: [
            {
                kind: 'scene',
                stage: 'Candlelight finds a scholar\'s desk. Parchment curls beside a brass inkwell.',
                text: 'The lid lifts on a quiet study that should not fit inside a chest. Dust motes turn gold. A half-finished page waits, as if the writer only stepped out for air.',
            },
            {
                kind: 'choice',
                stage: 'Two small ribbons mark the open book.',
                text: 'The scholar left a question in the margin: linger with the living moment, or read the cipher until the candle burns low?',
                choices: [
                    { id: 'seize', label: 'Seize the moment' },
                    { id: 'study', label: 'Study the cipher' },
                ],
            },
            {
                kind: 'loot',
                stage: 'The candle steadies. The page turns itself.',
                text: 'Whatever you chose, the chest keeps its promise: knowledge is a gift you can carry into the morning.',
                seize: 'You close the book on a smile. The moment stays, bright as a kept lantern.',
                study: 'The cipher yields a kind line: look closely, and the ordinary world answers.',
            },
        ],
    },
    {
        id: 'earth-spirit',
        title: 'The Sign of the Earth-Spirit',
        epigraph: 'In the tides of life, in the storm of deeds, I rise and fall.',
        biomes: ['forest', 'cliff', 'ember'],
        beats: [
            {
                kind: 'scene',
                stage: 'A green sign glows on the inside of the lid, mild as moss after rain.',
                text: 'Not a fright — a welcome. The Earth-Spirit of this hillside leaves a token for anyone who walks gently and looks up.',
            },
            {
                kind: 'choice',
                stage: 'The sign waits, patient as a standing stone.',
                text: 'Will you greet the living hill, or sit and copy the sign into your notebook?',
                choices: [
                    { id: 'seize', label: 'Greet the hillside' },
                    { id: 'study', label: 'Copy the sign' },
                ],
            },
            {
                kind: 'loot',
                stage: 'The glow folds back into the wood.',
                text: 'The spirit asks for nothing but attention. The chest answers with a traveler\'s share.',
                seize: 'You nod to the hill. Somewhere a bird answers, ordinary and perfect.',
                study: 'The copied sign fits in your palm like a pressed leaf.',
            },
        ],
    },
    {
        id: 'wager-moment',
        title: 'The Wager of the Moment',
        epigraph: 'Stay awhile, you are so fair!',
        biomes: ['beach', 'dunes', 'bazaar'],
        beats: [
            {
                kind: 'scene',
                stage: 'Warm air lifts from the chest, smelling of paper and orange peel.',
                text: 'A wager is written in a careful hand: if a moment is beautiful enough to ask it to stay, you have already won the day.',
            },
            {
                kind: 'choice',
                stage: 'The sentence hangs like a held note.',
                text: 'Do you keep the moment as it is, or turn the page to see how the wager ends?',
                choices: [
                    { id: 'seize', label: 'Stay awhile' },
                    { id: 'study', label: 'Read the wager' },
                ],
            },
            {
                kind: 'loot',
                stage: 'The page warms, then cools.',
                text: 'The wager was never a trap. It was an invitation to notice what is already good.',
                seize: 'You let the fair moment stay. It does, and then it walks on with you.',
                study: 'The last line is simple: beauty is a guest, not a prize to lock away.',
            },
        ],
    },
    {
        id: 'garden-lantern',
        title: 'The Lantern in the Garden',
        epigraph: 'A good man, in his darkest striving, still knows the right road.',
        biomes: ['snow', 'frost', 'swamp'],
        beats: [
            {
                kind: 'scene',
                stage: 'A palm-sized lantern rests in velvet, wick unlit, glass clean.',
                text: 'The garden beyond the chest is only painted on the lid, yet the lantern feels ready for a real path. Someone believed a small light was enough.',
            },
            {
                kind: 'choice',
                stage: 'The lantern\'s handle is cool brass.',
                text: 'Light it for the walk ahead, or study the maker\'s mark under the base?',
                choices: [
                    { id: 'seize', label: 'Light the lantern' },
                    { id: 'study', label: 'Read the maker\'s mark' },
                ],
            },
            {
                kind: 'loot',
                stage: 'A honey-colored glow fills the chest.',
                text: 'The lantern-bearer of the old tale needed no grand magic — only a steady hand and a kind road.',
                seize: 'The wick catches. The painted garden looks, for a breath, like morning.',
                study: 'The mark reads: for anyone still walking. That includes you.',
            },
        ],
    },
    {
        id: 'brass-astrolabe',
        title: 'The Scholar\'s Brass Astrolabe',
        epigraph: 'What you have inherited from your fathers, earn it in order to possess it.',
        biomes: ['meadow', 'desert', 'volcanic'],
        beats: [
            {
                kind: 'scene',
                stage: 'Brass rings nest like quiet planets. A star map is etched so fine it looks like frost.',
                text: 'The scholar measured the sky so the night would feel like a room with a ceiling. The astrolabe still turns, smooth as a well-kept hinge.',
            },
            {
                kind: 'choice',
                stage: 'One ring clicks into place.',
                text: 'Take a reading of this hour, or trace the constellations with a fingertip first?',
                choices: [
                    { id: 'seize', label: 'Take the reading' },
                    { id: 'study', label: 'Trace the stars' },
                ],
            },
            {
                kind: 'loot',
                stage: 'The rings settle. The chest smells faintly of oil and paper.',
                text: 'The sky does not hurry. The gift inside is meant for the next stretch of road.',
                seize: 'The reading is simple: you are exactly where the path needs you.',
                study: 'Each star has a name a child could learn. Wonder does not have to be difficult.',
            },
        ],
    },
    {
        id: 'parchment-cipher',
        title: 'The Restless Parchment',
        epigraph: 'Two souls, alas, are dwelling in my breast.',
        biomes: ['meadow', 'village', 'grove'],
        beats: [
            {
                kind: 'scene',
                stage: 'A ribboned scroll unrolls an inch, then waits, polite as a guest.',
                text: 'The scholar wanted both the wide world and the quiet desk. The chest keeps both wishes without asking you to pick a life, only a next step.',
            },
            {
                kind: 'choice',
                stage: 'The ribbon is the color of wheat.',
                text: 'Step back into the field with a lighter heart, or finish the last unfinished line?',
                choices: [
                    { id: 'seize', label: 'Return to the field' },
                    { id: 'study', label: 'Finish the line' },
                ],
            },
            {
                kind: 'loot',
                stage: 'The scroll rolls itself closed.',
                text: 'Either wish is honorable. The chest pays the finder either way.',
                seize: 'The field is still there, bright and ordinary. That is enough.',
                study: 'The finished line reads: begin again, kindly.',
            },
        ],
    },
]

function hashKey(chestId, biome, seed) {
    const text = String(chestId || 'chest') + '|' + String(biome || '') + '|' + String(seed == null ? 0 : seed)
    let hash = 2166136261
    for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i)
        hash = Math.imul(hash, 16777619)
    }
    return hash >>> 0
}

function storyById(id) {
    for (let i = 0; i < FAUST_CHEST_STORIES.length; i++) {
        if (FAUST_CHEST_STORIES[i].id === id) return FAUST_CHEST_STORIES[i]
    }
    return FAUST_CHEST_STORIES[0]
}

function getChestStory(chestId, biome, seed) {
    const kind = String(biome || '').toLowerCase()
    const preferred = []
    for (let i = 0; i < FAUST_CHEST_STORIES.length; i++) {
        const story = FAUST_CHEST_STORIES[i]
        if (kind && story.biomes.indexOf(kind) >= 0) preferred.push(story)
    }
    const pool = preferred.length > 0 ? preferred : FAUST_CHEST_STORIES
    const pick = pool[hashKey(chestId, kind, seed) % pool.length]
    return {
        id: pick.id,
        title: pick.title,
        epigraph: pick.epigraph,
        beats: pick.beats.map(function (beat) {
            return {
                kind: beat.kind,
                stage: beat.stage,
                text: beat.text,
                choices: beat.choices ? beat.choices.map(function (choice) {
                    return { id: choice.id, label: choice.label }
                }) : [],
                seize: beat.seize || '',
                study: beat.study || '',
            }
        }),
    }
}

function lootLine(loot) {
    const gems = Math.max(0, Math.round(Number(loot && loot.gems) || 0))
    const itemName = loot && typeof loot.itemName === 'string' && loot.itemName.length > 0
        ? loot.itemName
        : 'a traveler\'s keepsake'
    const gemWord = gems === 1 ? 'Gem' : 'Gems'
    return gems + ' ' + gemWord + ' · ' + itemName
}

function beatView(story, index, choiceId, loot) {
    const beat = story.beats[Math.max(0, Math.min(story.beats.length - 1, index))]
    let text = beat.text
    if (beat.kind === 'scene') text = story.epigraph + ' ' + beat.text
    if (beat.kind === 'loot') {
        const extra = choiceId === 'study' ? beat.study : beat.seize
        text = (extra ? extra + ' ' : '') + beat.text + ' You receive ' + lootLine(loot) + '.'
    }
    return {
        kind: beat.kind,
        stage: beat.stage,
        text: text,
        choices: beat.kind === 'choice' ? beat.choices : [],
        loot: beat.kind === 'loot' ? lootLine(loot) : '',
    }
}

function startChestStory(chestId, biome, seed, loot) {
    const story = getChestStory(chestId, biome, seed)
    const view = beatView(story, 0, '', loot)
    return {
        chestId: String(chestId || ''),
        storyId: story.id,
        title: story.title,
        beatIndex: 0,
        beatCount: story.beats.length,
        kind: view.kind,
        stage: view.stage,
        text: view.text,
        choices: view.choices,
        choiceId: '',
        loot: loot || { gems: 0, item: '', itemName: '' },
        lootLine: '',
        done: false,
        biome: String(biome || ''),
        seed: seed == null ? 0 : seed,
    }
}

function advanceChestStory(state, choiceIndex) {
    if (state == null || state.done === true) return state
    const story = storyById(state.storyId)
    const current = story.beats[state.beatIndex]
    let choiceId = state.choiceId || ''
    if (current && current.kind === 'choice') {
        const choices = current.choices || []
        const index = Math.max(0, Math.min(choices.length - 1, Math.round(Number(choiceIndex) || 0)))
        choiceId = choices[index] ? choices[index].id : 'seize'
    }
    const nextIndex = state.beatIndex + 1
    if (nextIndex >= story.beats.length) {
        return Object.assign({}, state, {
            done: true,
            choiceId: choiceId,
            choices: [],
            lootLine: lootLine(state.loot),
        })
    }
    const view = beatView(story, nextIndex, choiceId, state.loot)
    return Object.assign({}, state, {
        beatIndex: nextIndex,
        kind: view.kind,
        stage: view.stage,
        text: view.text,
        choices: view.choices,
        choiceId: choiceId,
        lootLine: view.loot,
        done: false,
    })
}

function skipChestStory(state) {
    if (state == null) return state
    const story = storyById(state.storyId)
    const last = story.beats.length - 1
    const view = beatView(story, last, state.choiceId || 'seize', state.loot)
    return Object.assign({}, state, {
        beatIndex: last,
        kind: view.kind,
        stage: view.stage,
        text: view.text,
        choices: [],
        lootLine: view.loot,
        done: false,
    })
}

function storyPlainText(story) {
    const src = story && story.beats ? story : getChestStory(story, '', 0)
    const bits = [src.title || '', src.epigraph || '']
    const beats = src.beats || []
    for (let i = 0; i < beats.length; i++) {
        bits.push(beats[i].stage || '', beats[i].text || '', beats[i].seize || '', beats[i].study || '')
        const choices = beats[i].choices || []
        for (let c = 0; c < choices.length; c++) bits.push(choices[c].label || '')
    }
    return bits.join(' ')
}

function storyIsEveryoneRated(story) {
    const text = (' ' + storyPlainText(story) + ' ').toLowerCase()
    for (let i = 0; i < BANNED.length; i++) {
        if (text.indexOf(BANNED[i]) >= 0) return false
    }
    return true
}

module.exports = {
    FAUST_CHEST_STORIES,
    getChestStory,
    startChestStory,
    advanceChestStory,
    skipChestStory,
    lootLine,
    storyIsEveryoneRated,
    storyPlainText,
}
