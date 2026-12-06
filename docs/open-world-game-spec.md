# Open World game

SplashCall's Open World card becomes a small peaceful game. The first minute should feel like wandering a Genshin hillside or a quiet GTA street: people are out in the field, nothing attacks you, and trouble starts only if you start it. This note is the contract for that first playable loop. Later phases are listed at the end and are not part of this pass.

## Core loop

You spawn in a bright outdoor place with a few people already walking around. You can:

- walk up and talk
- pick up food and gear lying in the grass
- open a bag, equip gear, and see your attack, defense, speed, and HP change
- swing only if you want to

A hit turns that person hostile. They chase and hit back until you leave them alone or you fall and wake up at the start. Beating one can drop what they were carrying. The built-in sword, staff, bow, and blaster stay the visible weapon. Equipables change the numbers, not the mesh, so the phone keeps using the CC0 Quaternius character and nature kit already in the card.

The right edge of the screen belongs to the card switcher (and the connect control above it). Health, the imagine field, the bag, and every play button sit inset from that edge. The world canvas can still fill the card. The buttons never do.

## NPC state machine

Each person has a temperament and a mood.

| Temperament | Home mood | If you hit them | If you hit someone in their group | Gives up after you stay 12 m away |
| --- | --- | --- | --- | --- |
| calm | peaceful | only they react | nobody else | 3.5 s |
| wary | neutral | only they react | nobody else | 6 s |
| loyal | peaceful | they react | allies within 8 m | 7 s |
| pack | neutral | they react | allies within 14 m | 7 s |

Moods move in one direction until they cool off:

1. **peaceful** or **neutral** is the start. Neutral means watchful. Neither mood deals damage, shoots, or chases.
2. A player hit moves the victim to **provoked** for 0.9 s. They turn toward you and still do not deal damage. A loyal or pack victim also pulls nearby allies who share their `group` into provoked. A calm or wary victim does not. Allies who are already down stay down.
3. When the 0.9 s ends they become **aggro**. Aggro melee characters close in and swing. Aggro ranged characters keep their distance and shoot. Another hit on someone already aggro keeps them aggro.
4. **De-aggro.** If you stay farther than 12 m for that temperament's give-up time, they return to their home mood and stop attacking. If you die, everyone on the field goes home immediately. Standing next to them does not cool them off.

People who are not aggro only wander. Walking into them does not count as an attack.

## Data the model fills

`/api/imagine-world` still asks xAI (`grok-4.7`) for one JSON object. The browser never sees the API key. The route keeps the same body cap, CORS list, and rate limit. The schema now asks for four kinds of records. The server checks the JSON and clamps it. Numbers that are too high or too low are pulled into range. Unknown enums, bad ids, and broken slots are dropped. A second pass over the same object does not change it.

### World

The world record stays what the card already renders: `name`, `biome` (meadow, desert, snow, swamp, volcanic, beach), `palette`, `sky`, `hills`, `props` (the CC0 nature assets only), `player`, and `weapon`. New arrays sit beside those: `items`, `equipables`, `pickups`, and `enemies` (the cast of NPCs).

### NPC / character

Each NPC kind:

- `name` (short)
- `count` (how many copies, 1 to 4, and the whole cast stays at or under 8 bodies)
- `health`, `speed`, `damage`
- `behavior`: `chase` or `ranged` is how they fight **after** they are aggro. `wander` is allowed and still will not attack first
- `model`: `character`, `procedural`, or `rock`. At most one kind uses the skinned character, so the phone is not cloning a crowd of skeletons
- `tint`, `scale`
- `temperament`: `calm`, `wary`, `loyal`, or `pack`
- `group`: a short slug such as `grove`
- `dialogue`: one or two short lines
- `loot`: an item or equipable id, or `""`
- optional `x` and `z` when a practice world needs someone standing in a known spot. The model is not asked to place people; the game scatters them

### Item

A consumable: `id` (slug), `name`, `stack` (1 to 20), `hp` (how much one use heals, 0 to 30).

### Equipable

`id`, `name`, `slot`, and stats. Slots are `head`, `body`, `weapon`, `offhand`, and `accessory`. Stats are integers: `attack` 0 to 12, `defense` 0 to 10, `speed` 0 to 4, `hp` 0 to 25 (added to max HP). A bad slot is dropped, not squeezed into another slot.

### Pickup

`item` (an id from the lists above), `x`, `z` inside the play field. Unknown ids are dropped.

### Stats in play

The player starts from the world's weapon damage, 0 defense, 0 speed, and 100 HP. Equipped pieces add on top. The totals are clamped (attack 60, defense 40, speed 12, HP 180). A hit deals `max(1, attack - defense)`. Speed adds a small amount to walk and run. Healing from food cannot go past max HP. Equipping extra HP raises the max and fills the new points if you were already at the old max.

## Seeded offline fallback

If xAI returns 403, the network fails, the body is not JSON, or the JSON has none of the world fields, the card does not sit on an error screen. It builds a world from the idea string with a seeded generator (`mulberry32` over a string hash) and starts play.

- The same idea always builds the same cast, gear, and pickups.
- A different idea builds a different cast.
- Every generated person starts at their home mood. The first person stands in front of the spawn, and one equipable lies within reach, so the loop is testable with no server.
- The practice worlds Meadow, Dunes, and Frost are hand-authored seeds of that same shape. Meadow is what you see when the card opens.

The 403 body is unchanged: the route still answers with the real xAI status and the credits sentence, and it still strips the key out of that sentence. The card shows that sentence in a small note that does not block the controls, plus a line that this is a local world and you can keep playing. Tests for the generator, the clamp, and the credits wording run in Node with no network and no key.

## Inventory and equip

The bag holds up to 16 stacks. Adding a stackable item fills an existing stack of the same id up to `stack`, then opens another stack. Anything past the cap is leftover. A world pickup is only removed when the bag accepts at least one.

Equip rules:

- Only equipables go into a slot, and only into their own slot.
- One piece per slot. Equipping a new weapon puts the old weapon back in the bag.
- Unequip returns the piece to the bag. If the bag has no free stack, the piece stays worn.
- Food is Use, not Equip. Use removes one and heals.

The bag is a panel on the left. It lists stacks, Equip / Use, and what is worn. Attack, defense, speed, and HP stay visible when the bag is closed.

## Controls

Desktop:

- WASD or arrows to move, Shift to run, Space to jump
- F or J, or a short click on the ground, to attack. A drag looks around
- E to talk or pick up, whichever is closer
- I to open and close the bag

Mobile (a coarse pointer, or a window under 900 px wide):

- Joystick on the lower left
- Attack, interact, and bag buttons stacked just to the right of the joystick
- Jump above those buttons

None of those controls, and not the imagine field or the health row, cross into the right-hand gutter (about 112 px). That gutter is the card switcher.

## Call sync

A call still shares only the avatar pose on the existing `OpenWorld-pose` channel: position, yaw, and animation, about ten times a second. The other person sees you walk. They do not share your bag, your gear, your hits, or NPC mood. Each phone simulates its own field. That keeps a 403 or a missed packet from desyncing a fight. A later pass can add a host snapshot if two players should share one field.

## Later phases

Not in this pass:

- **Quests.** A peaceful NPC offers a small job (deliver an item, talk to someone in another group) and a reward equipable.
- **More biomes in play.** The generator already knows desert, snow, swamp, volcanic, and beach. The next pass can give each its own props, sky, and a handful of local names instead of sharing one cast table.
- **Shops.** A calm NPC with a stock list. You trade stackable food for gear. Prices are data on the NPC, still validated JSON, still offline-seeded when xAI is down.
- **Shared fights.** Host-authoritative NPC mood and loot on top of the pose channel.
- **Weapon meshes** that match the equipped slot, still built from the current CC0 rig.
