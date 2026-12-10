export type MediaDivision = 'lifts' | 'cctv' | 'electrical';

export interface VideoTestimonialItem {
  id: string;
  division: MediaDivision;
  divisionLabel: string;
  title: string;
  serviceCategory: string;
  feedbackSummary: string;
  projectLocation?: string;
  status: 'placeholder' | 'published';
  expectedFolder: string;
  videoSrc?: string;
  posterSrc?: string;
  captionsSrc?: string;
}

/**
 * Centralized Video Testimonial Registry.
 * To publish a real customer recording, drop the .mp4 (and optional poster .jpg + .vtt captions)
 * into `/public/media/testimonials/<division>/` and change `status` to `'published'` with `videoSrc`.
 */
export const VIDEO_TESTIMONIALS: VideoTestimonialItem[] = [
  {
    id: 'test-lift-01',
    division: 'lifts',
    divisionLabel: 'Lift & Elevator Testimonials',
    title: 'Passenger & Home Elevator Handover Feedback',
    serviceCategory: 'Passenger & Home Elevators',
    feedbackSummary:
      'Placeholder slot ready for an authentic customer video review covering elevator installation, cabin finish, and VVVF ride smoothness.',
    status: 'placeholder',
    expectedFolder: '/public/media/testimonials/lifts/',
    posterSrc: '/images/svc-passenger.jpg',
  },
  {
    id: 'test-lift-02',
    division: 'lifts',
    divisionLabel: 'Lift & Elevator Testimonials',
    title: 'Hospital Lift & Preventive AMC Customer Story',
    serviceCategory: 'Hospital Elevators & AMC',
    feedbackSummary:
      'Placeholder slot ready for a healthcare or commercial facility manager testimonial once recorded and approved for publication.',
    status: 'placeholder',
    expectedFolder: '/public/media/testimonials/lifts/',
    posterSrc: '/images/svc-hospital.jpg',
  },
  {
    id: 'test-cctv-01',
    division: 'cctv',
    divisionLabel: 'CCTV & Security Testimonials',
    title: 'Commercial IP CCTV & NVR Deployment Review',
    serviceCategory: 'IP Camera & NVR Systems',
    feedbackSummary:
      'Placeholder slot ready for a client video walkthrough covering camera coverage, mobile remote view, and access control reliability.',
    status: 'placeholder',
    expectedFolder: '/public/media/testimonials/cctv/',
    posterSrc: '/images/svc-cctv.jpg',
  },
  {
    id: 'test-cctv-02',
    division: 'cctv',
    divisionLabel: 'CCTV & Security Testimonials',
    title: 'Apartment & Biometric Access System Testimonial',
    serviceCategory: 'Residential CCTV & Access Control',
    feedbackSummary:
      'Placeholder slot ready for an approved residential association or office security video testimonial.',
    status: 'placeholder',
    expectedFolder: '/public/media/testimonials/cctv/',
    posterSrc: '/images/svc-cctv.jpg',
  },
  {
    id: 'test-elec-01',
    division: 'electrical',
    divisionLabel: 'Electrical Service Testimonials',
    title: 'LT Distribution Panel & 3-Phase Infrastructure Review',
    serviceCategory: 'Electrical Panel & Power Distribution',
    feedbackSummary:
      'Placeholder slot ready for an authentic commercial or industrial electrical commissioning testimonial.',
    status: 'placeholder',
    expectedFolder: '/public/media/testimonials/electrical/',
    posterSrc: '/images/svc-electrical.jpg',
  },
  {
    id: 'test-elec-02',
    division: 'electrical',
    divisionLabel: 'Electrical Service Testimonials',
    title: 'Safety Audit, Earthing & Electrical Maintenance Story',
    serviceCategory: 'Electrical Safety & Maintenance',
    feedbackSummary:
      'Placeholder slot ready for a client maintenance or electrical troubleshooting review once uploaded.',
    status: 'placeholder',
    expectedFolder: '/public/media/testimonials/electrical/',
    posterSrc: '/images/svc-electrical.jpg',
  },
];
