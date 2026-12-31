# Where the people come from

Everything here was made by `lastlight/tools/people.js` from files that are free to use for anything (CC0).
The rot, veins, wounds, blood, dirt and tears are painted by `lastlight/tools/paint.js`.

| Used for | From |
|---|---|
| Bodies, faces, joint weights | MakeHuman (https://github.com/makehumancommunity/makehuman, assets are CC0) |
| Eyes, teeth, tongue, most skins, clothes, shoes and hair | MakeHuman system assets |
| Rotten woman's skin | "female zombie skin" by sohh (MakeHuman Skins 03) |
| Messy hair, cargo trousers | Cortu (MakeHuman Hair 01, Pants 01) |
| Screamer's dress | "shift dress" by MargaretToigo (MakeHuman Dress 01) |

The packs are at https://static.makehumancommunity.org/assets/assetpacks/index.html

## Making them again

Change who is who in `tools/cast.js`, then run:

    node people.js <source folder> <tools folder> [names, "shapes" or "bits"]

- The source folder needs `base.obj` and `rigs` (from MakeHuman's `data`), `targets`, and `un/<pack name>/` with each unpacked pack:
  system, skins02, skins03, hair01, pants01, dress01.
- The tools folder needs `npm install sharp meshoptimizer`. The game itself doesn't use them.
- If you add or remove a skin or a piece of clothing, make everyone again, because the pictures are numbered.
