/**
 * Shared open-world scale. Gems, quests, biome dressing, and the renderer
 * all read these so a 270 m basin stays one number everywhere.
 */

const PLAY_RADIUS = 135
const RIM_START = 122
const WORLD_GROUND_SIZE = 340
const SKIRT_INNER = 148
const SKIRT_OUTER = 340
const WORLD_GROUND_SEGMENTS = 136
const SPAWN_OVERLOOK_Y = 22
const SIGHT_CONE_DEG = 16
const RAMP_MIN_DEG = 18
const RAMP_MAX_DEG = 26
const ESCARPMENT_MIN_DEG = 38
const SPAWN_YAW = 0.62
const LOOK_X = -Math.sin(SPAWN_YAW)
const LOOK_Z = -Math.cos(SPAWN_YAW)
const PERP_X = -LOOK_Z
const PERP_Z = LOOK_X
const COVER_CULL_M = 52
const TREE_CULL_M = 118
const PATH_HALF_WIDTH = 2.15
const LINA_PATH_M = 8.6
const FOREGROUND_POI_M = 20
const WEENIE_POI_M = 104

const PATH_COLORS = {
    meadow: '#C4A57B',
    village: '#C4A57B',
    beach: '#AD956E',
    coast: '#AD956E',
    ember: '#756761',
    volcanic: '#756761',
    dunes: '#BD8557',
    desert: '#BD8557',
    bazaar: '#BD8557',
    frost: '#7F8084',
    snow: '#7F8084',
    swamp: '#6d6248',
}

function pathColorFor(kind) {
    if (kind != null && typeof PATH_COLORS[kind] === 'string') return PATH_COLORS[kind]
    return PATH_COLORS.meadow
}

module.exports = {
    PLAY_RADIUS,
    RIM_START,
    WORLD_GROUND_SIZE,
    SKIRT_INNER,
    SKIRT_OUTER,
    WORLD_GROUND_SEGMENTS,
    SPAWN_OVERLOOK_Y,
    SIGHT_CONE_DEG,
    RAMP_MIN_DEG,
    RAMP_MAX_DEG,
    ESCARPMENT_MIN_DEG,
    SPAWN_YAW,
    LOOK_X,
    LOOK_Z,
    PERP_X,
    PERP_Z,
    COVER_CULL_M,
    TREE_CULL_M,
    PATH_HALF_WIDTH,
    LINA_PATH_M,
    FOREGROUND_POI_M,
    WEENIE_POI_M,
    PATH_COLORS,
    pathColorFor,
}
