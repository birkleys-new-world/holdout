@tool
class_name Config
## All tuning numbers live here, carried over from the web version. Change them freely.

const TICK := 1.0 / 60.0
const CELL := 0.5          # metres per grid cell
const ROW_H := 0.48        # one row of wall blocks
const ROWS := 5            # wall height in rows (2.4 m)

# Physics layers (bit values). Names show in Project Settings > Layer Names.
const L_SOLID := 1          # walls, closed doors, glass: blocks walking and bullets
const L_PLAYER := 2
const L_ZOMBIE := 4
const L_DEBRIS := 8
const L_RAGDOLL := 16
const L_SHOOTABLE := 32     # open doors: bullets and sight, but you walk past
const L_OPAQUE := 64        # blocks line of sight
const L_GROUND := 128
const MASK_BULLET := L_SOLID | L_SHOOTABLE | L_GROUND
const MASK_SIGHT := L_OPAQUE

## hp: structural health of one block. pen: bullet energy needed to pass through.
const MATERIALS := {
	"brick": {"hp": 170, "pen": 62, "hard": true, "color": Color("8a4f3d")},
	"concrete": {"hp": 280, "pen": 95, "hard": true, "color": Color("8d8b84")},
	"drywall": {"hp": 48, "pen": 8, "hard": false, "color": Color("c9c4b6")},
	"wood": {"hp": 70, "pen": 15, "hard": false, "color": Color("7a5a3a")},
	"metal": {"hp": 300, "pen": 48, "hard": true, "color": Color("59656b")},
	"glass": {"hp": 4, "pen": 1, "hard": false, "color": Color(0.7, 0.85, 0.9, 0.25)},
	"siding": {"hp": 85, "pen": 17, "hard": false, "color": Color("7d8c8f")},
	"sandbag": {"hp": 420, "pen": 120, "hard": false, "color": Color("8c7b58")},
}
const THICKNESS := {"wood": 0.06, "siding": 0.09, "drywall": 0.08, "sandbag": 0.2}

## t: reload step times in seconds.
const WEAPONS := {
	"carbine": {"name": "M4 Carbine", "ammo": "rifleMag", "side": false, "feed": "mag", "modes": ["SEMI", "AUTO"], "rpm": 780, "capacity": 30,
		"muzzle_vel": 880.0, "damage": 46.0, "pellets": 1, "pen": 55.0, "structural": 24.0, "impulse": 44.0, "spread": 0.0055,
		"recoil_pitch": 0.011, "recoil_yaw": 0.013, "turn_rate": 10.0, "weight": 0.94, "noise": 48.0, "shake": 0.1, "barrel": 0.92, "kg": 3.4,
		"t": {"out": 0.5, "stow": 0.55, "in": 0.65, "rack": 0.4, "shell": 0.0, "pump": 0.0, "swap": 0.6}},
	"shotgun": {"name": "R870 Shotgun", "ammo": "shells", "side": false, "feed": "tube", "modes": ["PUMP"], "rpm": 400, "capacity": 6,
		"muzzle_vel": 400.0, "damage": 24.0, "pellets": 9, "pen": 17.0, "structural": 15.0, "impulse": 30.0, "spread": 0.042,
		"recoil_pitch": 0.05, "recoil_yaw": 0.035, "turn_rate": 8.5, "weight": 0.92, "noise": 46.0, "shake": 0.26, "barrel": 1.0, "kg": 3.6,
		"t": {"out": 0.3, "stow": 0.0, "in": 0.0, "rack": 0.5, "shell": 0.52, "pump": 0.52, "swap": 0.65}},
	"pistol": {"name": "M9 Pistol", "ammo": "pistolMag", "side": true, "feed": "mag", "modes": ["SEMI"], "rpm": 420, "capacity": 15,
		"muzzle_vel": 380.0, "damage": 33.0, "pellets": 1, "pen": 20.0, "structural": 12.0, "impulse": 32.0, "spread": 0.011,
		"recoil_pitch": 0.024, "recoil_yaw": 0.018, "turn_rate": 15.0, "weight": 1.0, "noise": 34.0, "shake": 0.045, "barrel": 0.72, "kg": 1.0,
		"t": {"out": 0.32, "stow": 0.45, "in": 0.5, "rack": 0.32, "shell": 0.0, "pump": 0.0, "swap": 0.35}},
	"smg": {"name": "MP5", "ammo": "smgMag", "side": false, "feed": "mag", "modes": ["AUTO", "SEMI"], "rpm": 800, "capacity": 30,
		"muzzle_vel": 400.0, "damage": 31.0, "pellets": 1, "pen": 20.0, "structural": 11.0, "impulse": 26.0, "spread": 0.009,
		"recoil_pitch": 0.0065, "recoil_yaw": 0.009, "turn_rate": 12.5, "weight": 0.98, "noise": 34.0, "shake": 0.05, "barrel": 0.78, "kg": 2.8,
		"t": {"out": 0.42, "stow": 0.5, "in": 0.58, "rack": 0.4, "shell": 0.0, "pump": 0.0, "swap": 0.5}},
	"rifle": {"name": "Hunting Rifle", "ammo": "r308", "side": false, "feed": "tube", "modes": ["BOLT"], "rpm": 300, "capacity": 5,
		"muzzle_vel": 820.0, "damage": 150.0, "pellets": 1, "pen": 115.0, "structural": 60.0, "impulse": 130.0, "spread": 0.0022,
		"recoil_pitch": 0.055, "recoil_yaw": 0.025, "turn_rate": 7.5, "weight": 0.92, "noise": 52.0, "shake": 0.34, "barrel": 1.08, "kg": 4.2,
		"t": {"out": 0.35, "stow": 0.0, "in": 0.0, "rack": 0.55, "shell": 0.5, "pump": 0.95, "swap": 0.7}},
	"hands": {"name": "Empty hands", "ammo": "pistolMag", "side": true, "feed": "mag", "modes": ["SEMI"], "rpm": 60, "capacity": 0,
		"muzzle_vel": 0.0, "damage": 0.0, "pellets": 0, "pen": 0.0, "structural": 0.0, "impulse": 0.0, "spread": 0.0,
		"recoil_pitch": 0.0, "recoil_yaw": 0.0, "turn_rate": 16.0, "weight": 1.0, "noise": 0.0, "shake": 0.0, "barrel": 0.45, "kg": 0.0,
		"t": {"out": 0.0, "stow": 0.0, "in": 0.0, "rack": 0.0, "shell": 0.0, "pump": 0.0, "swap": 0.3}},
}

## name, weight per unit (kg)
const ITEMS := {
	"pistolMag": {"name": "Pistol magazine", "kg": 0.35}, "smgMag": {"name": "SMG magazine", "kg": 0.55},
	"rifleMag": {"name": "Rifle magazine", "kg": 0.5}, "shells": {"name": "Shotgun shells", "kg": 0.05},
	"r308": {"name": ".308 rounds", "kg": 0.04}, "bandage": {"name": "Bandage", "kg": 0.1}, "medkit": {"name": "Medkit", "kg": 0.9},
	"frag": {"name": "Frag grenade", "kg": 0.4}, "plank": {"name": "Planks", "kg": 0.5},
	"vest1": {"name": "Stab vest", "kg": 3.0, "block": 0.3, "dura": 120.0}, "vest2": {"name": "Plate carrier", "kg": 7.0, "block": 0.5, "dura": 260.0},
	"pack1": {"name": "School backpack", "kg": 0.8, "holds": 15.0}, "pack2": {"name": "Hiking pack", "kg": 1.5, "holds": 22.0},
	"pack3": {"name": "Military rucksack", "kg": 2.0, "holds": 32.0},
}
const POCKETS := 8.0 # kg you can carry with no backpack

const PLAYER := {
	"radius": 0.27, "hp": 100.0, "stamina": 100.0,
	"walk": 3.1, "sprint": 5.1, "ads": 1.75, "crouch": 1.45, "slow": 1.3, "prone": 0.6,
	# Momentum, m/s². Walking is quick to start and stop; a sprint takes a moment to build and to bleed off.
	"accel": 14.0, "decel": 18.0, "sprint_accel": 8.0, "sprint_decel": 13.0,
	"lean": 0.42, "lean_crouch": 0.34, # how far the head moves out to the side
	"eye": 1.6, "eye_crouch": 0.85, "eye_prone": 0.4, "gun_y": 1.38, "gun_y_crouch": 0.88, "gun_y_prone": 0.3,
}

const ZOMBIES := {
	"walker": {"hp": 125.0, "head": 30.0, "limb": 50.0, "speed": [0.95, 1.7], "scale": 1.0, "dmg": 11.0, "reach": 1.0, "structure": 13.0, "mass": 75.0, "attack": 1.0},
	"runner": {"hp": 85.0, "head": 28.0, "limb": 38.0, "speed": [3.6, 4.4], "scale": 0.96, "dmg": 8.0, "reach": 1.0, "structure": 8.0, "mass": 62.0, "attack": 0.7},
	"brute": {"hp": 900.0, "head": 170.0, "limb": 340.0, "speed": [1.25, 1.5], "scale": 1.32, "dmg": 32.0, "reach": 1.35, "structure": 75.0, "mass": 230.0, "attack": 1.35},
}
