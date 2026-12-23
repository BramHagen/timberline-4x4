/** How many kinds of ground there are: leaves, moss, gravel, mud, rock, grass and river bed. */
const LAYERS = 7

/** Colours and normals of the ground. Half the size on low quality: a third of the download, and on a small picture you cannot tell. */
export const groundFiles = (small: boolean) => {
  const all = (end: string) => Array.from({ length: LAYERS }, (_, i) => `tex/${small ? 'low/' : ''}ground${i}${end}`)
  return { colors: all('.webp'), normals: all('_n.jpg') }
}

/** Everything `loadAssets` needs, so the downloads can start before the game code is there. */
export const assetFiles = (small: boolean) => {
  const { colors, normals } = groundFiles(small)
  return [
    ...colors, ...normals,
    'tex/boughs.webp', 'tex/undergrowth.webp', 'tex/bark0.webp', 'tex/bark1.webp', 'tex/bark0_n.jpg', 'tex/bark1_n.jpg', 'tex/planks.webp', 'tex/planks_n.jpg',
    'models/rocks.glb', 'models/wood.glb',
  ]
}
