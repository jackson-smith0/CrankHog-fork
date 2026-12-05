// The Pixel Road: a 16-bit side-scrolling ride view. Pure, so the renderer
// only reads the stores, calls renderFrame and copies the pixels to a canvas.
export { BIOMES, BIOME_IDS, biomeAt, createWorld, type BiomeId, type BiomeMix, type World } from './biomes'
export { followCamera } from './camera'
export { DUSK_S, nightAmount, placeForZone, sunTimes, type Place } from './daylight'
export { renderFrame, type CastInput, type FrameCaches, type SceneInput } from './frame'
export { castBox, castScreenX, HOG_IN_SHOT_M, intersects, LANE, pixelLayout, ART_H, ROAD_BASE, type PixelLayout, type Rect } from './layout'
export { seedFromId } from './noise'
export { Raster } from './raster'
export { FLAT_ROAD, hillsRoad, PX_PER_M, reliefRoad, roadHeight, roadSlope, shapeSlope, visualGradePct, type RoadShape } from './road'
export { journeyRise, ProfileClimb, routeRise, steadyRise, type Rise } from './relief'
export { SpriteCache, standingNext, type CastKind } from './sprites'
export { CLEAR, describeWeather, weatherNow, weatherTimeline, type WeatherKind, type WeatherNow, type WeatherTimeline } from './weather'
