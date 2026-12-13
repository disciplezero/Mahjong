/* Quartets puzzles. Each puzzle is four groups, easiest first. Add new puzzles at the end only: the index is the puzzle's number. */
(function (root) {
  'use strict';
  var P = [
    ['Fruits: BANANA, MANGO, PEAR, PLUM', 'Shades of purple: LILAC, VIOLET, MAUVE, LAVENDER', 'Things with keys: PIANO, MAP, KEYBOARD, LOCK', '___ball: FOOT, BASE, SNOW, MEAT'],
    ['Farm animals: COW, PIG, GOAT, SHEEP', 'Card games: SNAP, RUMMY, POKER, BRIDGE', '___fish: GOLD, CAT, SWORD, STAR', 'Silent K: KNIFE, KNEE, KNOT, KNIGHT'],
    ['Planets: MARS, VENUS, SATURN, MERCURY', 'Elements: IRON, NEON, TIN, ZINC', 'Things you cast: SPELL, VOTE, NET, SHADOW', 'Hidden numbers: OFTEN, STONE, WEIGHT, CANINE'],
    ['Breakfast foods: TOAST, CEREAL, BACON, PANCAKE', 'Greetings: HI, HEY, HOWDY, HELLO', '___ cake: CHEESE, SPONGE, CARROT, FRUIT', 'Put an S in front for a new word: NOW, TOP, PEAR, WING'],
    ['Colors: RED, PURPLE, GREEN, BLUE', 'Citrus fruits: LEMON, LIME, ORANGE, TANGERINE', 'Feeling sad: DOWN, LOW, GLUM, MOPEY', '___board: SKATE, SURF, CHESS, KEY'],
    ['Weather: RAIN, SNOW, HAIL, FOG', 'Baby animals: CUB, FOAL, KID, CALF', 'Things with shells: EGG, TURTLE, SNAIL, TACO', '___storm: BRAIN, SAND, FIRE, BARN'],
    ['Musical instruments: DRUM, FLUTE, VIOLIN, TRUMPET', 'Trees: OAK, PINE, BIRCH, MAPLE', 'Things with needles: CACTUS, PORCUPINE, COMPASS, SYRINGE', '___stick: CHOP, LIP, YARD, JOY'],
    ['Ocean animals: WHALE, SHARK, OCTOPUS, DOLPHIN', 'In the sky: CLOUD, MOON, KITE, RAINBOW', 'Things with arms: CHAIR, SWEATER, SOFA, ROBOT', 'Hidden animals: SCATTER, BEARD, PIGMENT, BOWLING'],
    ['Vegetables: CARROT, POTATO, ONION, PEA', 'Units of time: SECOND, MINUTE, HOUR, DAY', 'Rhymes with "bee": KEY, TEA, SEA, KNEE', '___light: SPOT, FLASH, MOON, HEAD'],
    ['Sports: TENNIS, GOLF, HOCKEY, RUGBY', 'Things with wings: BAT, PLANE, BUTTERFLY, ANGEL', 'In a wallet: CASH, CARD, PHOTO, RECEIPT', 'Mini___: BUS, VAN, SKIRT, BAR'],
    ['Pets: DOG, CAT, HAMSTER, PARROT', 'Hot things: SUN, OVEN, FIRE, LAVA', '___fly: DRAGON, BUTTER, HORSE, HOUSE', '___walk: SIDE, BOARD, MOON, CROSS'],
    ['Shapes: CIRCLE, SQUARE, TRIANGLE, OVAL', 'Dances: WALTZ, TANGO, SALSA, TWIST', 'Sauces: KETCHUP, MUSTARD, GRAVY, PESTO', 'Love ___: SONG, BIRD, LETTER, BUG'],
    ['Body parts: ARM, LEG, NOSE, EAR', 'Parts of a clock: HAND, FACE, DIAL, CHIME', 'Things you can pick: LOCK, FIGHT, TEAM, GUITAR', 'Hidden body parts: CHINA, WHIP, SHINE, BROWSE'],
    ['Desserts: PIE, CAKE, PUDDING, COOKIE', 'Computer parts: MOUSE, SCREEN, KEYBOARD, MONITOR', 'Sweet ___: TOOTH, HEART, PEA, DREAMS', 'Sound like letters: BEE, JAY, EYE, WHY'],
    ['At the beach: SAND, WAVE, SHELL, TOWEL', 'Hand gestures: POINT, SALUTE, CLAP, SNAP', '___fish: SWORD, CAT, JELLY, MONK', '___paper: NEWS, WALL, TISSUE, WAX'],
    ['Tools: HAMMER, SAW, DRILL, WRENCH', 'Past tense verbs: RAN, ATE, WENT, SANG', 'At the dentist: CHAIR, FLOSS, BRACES, FILLING', 'Hidden vehicles: SCARF, VANILLA, STRAIN, CABIN'],
    ['Hot drinks: TEA, COFFEE, COCOA, CIDER', 'Things you can break: RECORD, ICE, NEWS, PROMISE', 'Golf words: TEE, PAR, EAGLE, BIRDIE', '___ cream: SOUR, SUN, WHIPPED, SHAVING'],
    ['Insects: ANT, BEE, BEETLE, WASP', 'Things that sting: NETTLE, JELLYFISH, SCORPION, STINGRAY', 'Things with a queen: CHESS, DECK, HIVE, PROM', '___hill: DOWN, UP, FOOT, MOLE'],
    ['Gems: RUBY, DIAMOND, EMERALD, PEARL', 'Baseball words: INNING, PITCHER, DUGOUT, UMPIRE', 'Shades of green: OLIVE, MINT, LIME, SAGE', 'Hidden metals: ENVIRONMENT, LEADER, SATIN, MARIGOLD'],
    ['Pasta: SPAGHETTI, PENNE, LASAGNA, MACARONI', 'Cheeses: CHEDDAR, BRIE, FETA, SWISS', 'Things with holes: SPONGE, NET, DONUT, SIEVE', '___bread: CORN, GINGER, SHORT, BANANA'],
    ['Months: MAY, JUNE, AUGUST, MARCH', 'Ways to walk: STROLL, STOMP, TIPTOE, TRUDGE', 'Can, should, and more: MIGHT, CAN, SHOULD, MUST', '___bug: LADY, BED, STINK, DOODLE'],
    ['Birds: ROBIN, EAGLE, CROW, SWAN', 'Show off: BRAG, GLOAT, BOAST, SWAGGER', '___ dive: NOSE, SKY, SCUBA, DEEP', 'Start with a vehicle: CARPET, VANISH, TRAMPOLINE, CABBAGE'],
    ['Ways to say yes: YEP, SURE, OKAY, YEAH', 'Things with wheels: BIKE, WAGON, TRUCK, SKATEBOARD', 'Things with horns: RHINO, UNICORN, TUBA, GOAT', '___ wheel: FERRIS, STEERING, SPINNING, PIN'],
    ['Countries: CHINA, TURKEY, CHILE, JORDAN', 'Thanksgiving food: STUFFING, GRAVY, YAMS, PIE', 'Peppers: JALAPENO, BELL, CAYENNE, HABANERO', 'Fine ___: PRINT, DINING, ART, LINE'],
    ['In a classroom: DESK, BOARD, CHALK, RULER', 'Leaders: KING, CHIEF, BOSS, CAPTAIN', '___ game: VIDEO, BALL, GUESSING, WAITING', 'Silent L: WALK, YOLK, HALF, CALM'],
    ['Breads: BAGEL, ROLL, BUN, LOAF', 'Hairstyles: BRAID, PONYTAIL, MOHAWK, BOB', 'Take it easy: LOUNGE, IDLE, LAZE, RELAX', 'Egg ___: SHELL, NOG, PLANT, WHITE'],
    ['Furniture: SOFA, TABLE, BED, DRESSER', 'In the garden: SHED, POND, PATIO, HEDGE', 'Things you can make: MONEY, FRIENDS, SENSE, NOISE', 'Rhymes with "red": SLED, BREAD, THREAD, SAID'],
    ['In space: STAR, COMET, ROCKET, MOON', 'Famous people: IDOL, CELEB, LEGEND, ICON', 'Honey___: BEE, COMB, DEW, SUCKLE', '___ship: FRIEND, HARD, WAR, OWNER'],
    ['Clothes: SHIRT, PANTS, JACKET, SCARF', 'Things with buttons: REMOTE, ELEVATOR, CALCULATOR, DOORBELL', 'Eat fast: WOLF, GOBBLE, INHALE, DEVOUR', 'Hidden bugs: MOTHER, BEEF, TICKET, GIANT'],
    ['Rooms of a house: KITCHEN, BATHROOM, BEDROOM, DEN', 'Animal homes: NEST, HIVE, BURROW, LAIR', 'Where old boxes go: ATTIC, BASEMENT, GARAGE, CLOSET', '___room: MUSH, BALL, CLASS, SHOW'],
    ['Fruits with a pit: PEACH, CHERRY, PLUM, APRICOT', 'Pinkish colors: CORAL, SALMON, ROSE, BLUSH', 'Fish: COD, TUNA, BASS, PIKE', 'Parts of a guitar: STRING, FRET, NECK, BRIDGE'],
    ['Units of length: INCH, FOOT, YARD, MILE', 'Outside the house: LAWN, PATIO, DECK, PORCH', 'Move slowly: CRAWL, CREEP, DAWDLE, PLOD', '___stone: KEY, TOMB, BRIM, COBBLE'],
    ['In a pencil case: PEN, ERASER, CRAYON, MARKER', 'Animal pens: STALL, STY, COOP, HUTCH', 'Things with a cap: BOTTLE, KNEE, ICE, HUB', 'Start with a vegetable: PEASANT, CORNER, BEETLE, YAMMER'],
    ['Big cats: LION, TIGER, LEOPARD, JAGUAR', 'Things that roar: ENGINE, CROWD, THUNDER, FIRE', 'Things with spots: DICE, LADYBUG, DALMATIAN, DOMINO', '___ lily: WATER, CALLA, EASTER, DAY'],
    ['Snacks: CHIPS, POPCORN, PRETZEL, NUTS', 'Silly or crazy: BATTY, BONKERS, LOOPY, WACKY', 'Things that pop: BALLOON, BUBBLE, CORK, TOASTER', 'Hidden "ear": PEARL, HEART, BEARD, LEARN'],
    ['At a wedding: BRIDE, CAKE, VEIL, RING', 'Boats: CANOE, YACHT, FERRY, RAFT', 'A whole lot: HEAP, TON, LOAD, PILE', '___ring: EAR, BOXING, KEY, ONION'],
    ['Nuts: PEANUT, WALNUT, CASHEW, ALMOND', 'Cookies: SUGAR, OATMEAL, GINGERSNAP, SHORTBREAD', '___ butter: APPLE, COCOA, SHEA, BODY', 'Hidden trees: STASH, HELMET, SPINE, SOAKED'],
    ['Kitchen machines: TOASTER, BLENDER, OVEN, FRIDGE', 'In the bathroom: TUB, SINK, TOWEL, MIRROR', 'Cold things: ICE, SNOW, GLACIER, POPSICLE', 'Drop the first letter for a new word: WHEAT, CLAMP, PRICE, GLOVE'],
    ['In the forest: TREE, MOSS, FERN, LOG', 'Things you write in: DIARY, JOURNAL, NOTEBOOK, PLANNER', 'Family ___: REUNION, NAME, ROOM, BUSINESS', 'Rhymes with "turn": BURN, LEARN, CHURN, EARN'],
    ['Pizza toppings: PEPPERONI, MUSHROOM, OLIVE, ONION', 'Things with layers: CAKE, LASAGNA, PARFAIT, CROISSANT', 'Greens: SAGE, MINT, EMERALD, KELLY', 'Start with a pet: CATALOG, DOGWOOD, RATTLE, FISHERMAN'],
    ['Bodies of water: LAKE, RIVER, POND, OCEAN', 'Things that run: NOSE, FAUCET, MASCARA, ENGINE', 'Things with waves: RADIO, HAIR, MICROWAVE, BRAIN', '___side: OUT, IN, BED, FIRE'],
    ['Party things: BALLOON, CAKE, CANDLE, PRESENT', 'Time words: PAST, FUTURE, TODAY, TOMORROW', 'Things you blow: BUBBLE, WHISTLE, KISS, NOSE', 'Cheese___: BURGER, CLOTH, GRATER, BOARD'],
    ['Superpowers: FLIGHT, STRENGTH, SPEED, TELEPATHY', 'At the airport: GATE, RUNWAY, TERMINAL, LUGGAGE', '___boat: ROW, SAIL, TUG, GRAVY', '___light: FLASH, SPOT, MOON, SKY'],
    ['Made of glass: WINDOW, MIRROR, VASE, BOTTLE', 'Baby things: CRIB, RATTLE, BIB, STROLLER', '___ cleaner: VACUUM, DRY, PIPE, CARPET', 'Rhymes with "face": LACE, BASE, CHASE, SPACE'],
    ['Yellow things: BANANA, LEMON, SUN, CANARY', 'Small birds: FINCH, WREN, SPARROW, ROBIN', 'Sour foods: VINEGAR, PICKLE, LIME, YOGURT', '___flower: WALL, MAY, ELDER, PASSION'],
    ['Things with strings: GUITAR, KITE, PUPPET, HARP', 'Things with tails: COMET, MONKEY, PEACOCK, TADPOLE', '___ show: TALK, GAME, ROAD, MAGIC', 'Rhymes with "car": STAR, JAR, BAR, SCAR'],
    ['Dog breeds: POODLE, BEAGLE, BOXER, PUG', 'Athletes: GOLFER, JOCKEY, DIVER, SKATER', 'Rhymes with "rug": MUG, HUG, BUG, PLUG', 'Hidden birds: CROWN, BOWL, HENCE, EMULATE'],
    ['Christmas decorations: TREE, STAR, STOCKING, WREATH', 'Footwear: SLIPPER, SANDAL, BOOT, SNEAKER', 'Santa\'s reindeer: DASHER, PRANCER, VIXEN, BLITZEN', '___fruit: PASSION, JACK, GRAPE, DRAGON'],
    ['School subjects: MATH, ART, MUSIC, HISTORY', 'Ancient ___: GREECE, EGYPT, ROME, RUINS', '___ gallery: PHOTO, SHOOTING, PEANUT, PICTURE', '___box: LUNCH, SHOE, SAND, JUKE'],
    ['Shoes: BOOT, SANDAL, SLIPPER, CLOG', 'Block up: JAM, PLUG, DAM, CORK', 'In Cinderella: PUMPKIN, MIDNIGHT, BALL, GODMOTHER', 'Hidden "and": HANDLE, CANDY, WANDER, BANDIT'],
    ['Kinds of music: ROCK, POP, JAZZ, COUNTRY', 'Stones: PEBBLE, BOULDER, GRAVEL, STONE', 'Dads: PA, DAD, PAPA, DADDY', '___ club: BOOK, GOLF, FAN, CHESS'],
    ['Card suits: HEART, DIAMOND, CLUB, SPADE', 'Garden tools: RAKE, HOE, TROWEL, SHEARS', 'Organs: LUNG, LIVER, KIDNEY, BRAIN', '___house: LIGHT, GREEN, TREE, DOG'],
    ['Round things: BALL, COIN, WHEEL, PLATE', 'Dances and parties: PROM, GALA, DISCO, FORMAL', 'Things you flip: SWITCH, PAGE, CARD, OMELET', '___chair: ARM, HIGH, ROCKING, DECK'],
    ['At the bakery: MUFFIN, CROISSANT, DONUT, SCONE', 'Rhymes with "stone": PHONE, BONE, CONE, ZONE', 'Nothing at all: NIL, ZILCH, NADA, ZIP', 'Hidden fish: CODE, CARPET, BASSOON, FEEL']
  ];
  var PUZZLES = P.map(function (p, i) {
    return {
      id: i,
      groups: p.map(function (g, d) {
        var k = g.lastIndexOf(': ');
        return { name: g.slice(0, k), level: d, words: g.slice(k + 2).split(', ') };
      })
    };
  });
  root.QuartetsPuzzles = PUZZLES;
  if (typeof module !== 'undefined') module.exports = PUZZLES;
})(typeof self !== 'undefined' ? self : this);
