# Glass Jaw

A physics-driven fist fight in an underground car park, inspired by Sub Rosa. Every fighter is an active ragdoll:
18 rigid bodies held up by joint motors, with IK steering each hand and foot. Nothing is a canned animation, so
punches, stumbles, blocks and knockouts all come out of the simulation.

## Play

```bash
npm start
```

Then open http://localhost:8080. There is nothing to install or build (Node 18+ is only used as a static file server).

| Mode | Rules |
| --- | --- |
| Fight | One on one. Win two rounds by ten-count. |
| Brawl | Four fighters, last one standing. |
| Bloodball | First to seven. Baskets score 2, knockouts score 1. |
| Practice | A dummy, weapons, a punch bag and a ball. More options in the pause menu. |

## Controls

| Input | Action |
| --- | --- |
| Mouse / WASD / Shift | Look, move, run |
| Left / right mouse button | Left / right hand. Hold to load, let go to punch |
| Flick while loading | Sideways: hook. Up: uppercut. Down: overhand |
| Q / E | Grab or drop with the left / right hand |
| R | Hold, then let go to throw what you hold |
| F, C, V, Space, Z / X | Guard, duck, kick, jump, lean |
| P / Esc | First or third person / pause |

Gamepads and touch screens also work.

## How it works

| File | What it does |
| --- | --- |
| `src/physics.js` | Rigid-body solver: sub-stepped impulses, soft joints with motors and limits, capsule and box contacts, friction, bounce, sleeping |
| `src/fighter.js` | The ragdoll: balance, step planner, two-bone IK, punches, kicks, grabs, throws, falling and getting up |
| `src/health.js` | Injuries: concussion, pain, jaw, teeth, nose, eyes, ribs, liver, limbs, blood |
| `src/game.js` | Turns solver contacts into hits, and runs the match rules |
| `src/ai.js` | Opponents. They use the same input struct as the player |
| `src/arena.js` | Level collision, items, hoop and punch bag |
| `src/character.js`, `geo.js`, `stage.js`, `blood.js` | Rendering with Three.js |
| `src/audio.js` | All sound, synthesised at run time |

Good places to start tuning: joint strengths in `JOINTS` (`fighter.js`), hit strength in `STRIKER` (`game.js`) and
the damage curve in `Health.hit` (`health.js`).

## Tests

```bash
npm test
```

Runs the full simulation headlessly: standing, walking, two-handed punching, knockouts, the broken jaw, ball
handling, weapons, and AI matches in every mode.

Three.js is vendored in `vendor/` under its MIT licence.
