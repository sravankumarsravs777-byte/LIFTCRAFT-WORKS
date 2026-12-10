# LIFTCRAFT WORKS — Media Upload Guide

Drop your actual photographs and customer video testimonials into these folders without changing component code:

## 1. Customer Testimonial Videos
- **Lifts & Elevators:** `/public/media/testimonials/lifts/` (`.mp4` video + optional `.jpg` poster + optional `.vtt` English captions)
- **CCTV & Security:** `/public/media/testimonials/cctv/`
- **Electrical Services:** `/public/media/testimonials/electrical/`
After adding a file, register it in `apps/website/lib/testimonials-data.ts` (`status: 'published'`, `videoSrc: '/media/testimonials/...'`).

## 2. Actual Completed Project Photos
- **Lifts:** `/public/media/projects/lifts/`
- **CCTV:** `/public/media/projects/cctv/`
- **Electrical:** `/public/media/projects/electrical/`
Register new items in `apps/website/lib/gallery-data.ts` with `isActualProject: true`.

## 3. Illustrative Service Photos
- `/public/media/services/lifts/`
- `/public/media/services/cctv/`
- `/public/media/services/electrical/`
