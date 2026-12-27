# Apnaa courtyard scene

The supplied [courtyard artwork](public/images/apnaa-courtyard.png) is displayed with its original colors and a contrast overlay. The [particle scene](src/components/scene/ParticleScene.tsx) morphs from a heart to the family portrait as the daily question comes into view. [Emotion Agency](https://emotion-agency.com/) inspired the scrolling transition.

## Room paintings

Eight original room illustrations were generated with imagegen and stored as local JPEGs. [RoomBackdrop](src/components/scene/RoomBackdrop.tsx) decodes the next illustration before starting its crossfade. The [ambient animations](src/components/scene/roomMotion.ts) use coordinates tied to each painting. When replacing artwork, update the coordinates of its light sources and moving details as well as the mobile framing in scene.css.

## Archived lake concept

I generated [violet-lake.png](public/images/violet-lake.png) with built-in image generation. The final prompt was

> Use case: stylized-concept. Asset type: full bleed 16:9 panoramic environment background for a high-end interactive design studio website. Generate a beautiful immersive world, a calm reflective mountain lake at lavender twilight with lush iridescent deep violet grasses at the banks, gently rolling islands of saturated purple heather, and enigmatic massive faceted purple rock spires grouped along the far left and right shores with hazy layered periwinkle mountain silhouettes beyond. An ethereal surreal landscape with the craft of a high-end cinematic 3D Octane render. The upper 56 percent is a spacious gradient sky of cool soft periwinkle fading to hazy pinkish lilac on the horizon, subtle airy thin pink clouds lit from below. Frame with dramatic dark indigo crags near both side edges, receding to low, misty hills and a luminous empty opening at the very center of the landscape. The middle of the sky must be very clear, open and gently lit, the negative space here is important. Horizon around 59 percent, a lake of rippling reflective amethyst water across the lower portion, with rich velvety dark purple textured blades of grass and tiny meadow flowers in the bottom corners catching the light. Calm magical, art-directed and tactile. Subtle vignette. A pure landscape only. NO sun disk, NO moon, no people, no heart, no architecture, no floating objects, no graphics, no typography, text, border, watermark, labels or UI.
