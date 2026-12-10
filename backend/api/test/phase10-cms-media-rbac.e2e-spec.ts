import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  BlogCategory,
  BusinessDivision,
  MediaFolder,
  ServiceCategory,
  TestimonialCategory,
  UserRole,
  WebsiteContentStatus,
} from '@lcw/shared';
import { MongoMemoryServer } from 'mongodb-memory-server';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import request from 'supertest';
import { AppModule } from '../src/app.module';

// Minimal valid 1x1 PNG bytes (passes PNG magic-byte verification)
const VALID_PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

const SECOND_PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d494844520000000200000002080600000072b60d240000000e49444154789c6360606060000000050001a5f645400000000049454e44ae426082',
  'hex',
);

describe('Phase 10 Advanced Website CMS, Media Library, Portfolio, Testimonials, Blog, SEO & RBAC (e2e)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let storageDir: string;

  const SUPER_ADMIN_MOBILE = '9876510099';
  const SUPER_ADMIN_PASS = 'LcwPhase10Admin!2026';

  beforeAll(async () => {
    storageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lcw-phase10-'));
    mongod = await MongoMemoryServer.create();

    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri();
    process.env.LOCAL_STORAGE_ROOT = storageDir;
    process.env.JWT_ACCESS_SECRET = 'phase10-access-secret-32-chars-min!';
    process.env.JWT_REFRESH_SECRET = 'phase10-refresh-secret-32-chars-min';
    process.env.KYC_ENCRYPTION_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    process.env.INITIAL_SUPER_ADMIN_NAME = 'Phase10 Super Admin';
    process.env.INITIAL_SUPER_ADMIN_MOBILE = SUPER_ADMIN_MOBILE;
    process.env.INITIAL_SUPER_ADMIN_EMAIL = 'phase10-admin@liftcraftworks.test';
    process.env.INITIAL_SUPER_ADMIN_PASSWORD = SUPER_ADMIN_PASS;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  }, 60000);

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
    if (storageDir) {
      await fs.rm(storageDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  it('enforces CMS/Media RBAC, consent gates, draft/publish workflows, revisions, and public enquiry source tracking', async () => {
    const http = request(app.getHttpServer());

    // Login Super Admin
    const adminLogin = await http
      .post('/api/v1/auth/crm/login')
      .send({ identifier: SUPER_ADMIN_MOBILE, password: SUPER_ADMIN_PASS })
      .expect(201);
    const adminToken = adminLogin.body.data.accessToken as string;

    // Provision role users: CONTENT_EDITOR, MARKETING_MANAGER, WEBSITE_MANAGER
    const editorMobile = '9876510101';
    const editorPass = 'EditorPass!2026';
    await http
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'LCW Content Editor',
        mobile: editorMobile,
        email: 'editor@liftcraftworks.test',
        password: editorPass,
        roleName: UserRole.CONTENT_EDITOR,
        department: 'Content',
      })
      .expect(201);

    const mktMobile = '9876510102';
    const mktPass = 'MktPass!2026';
    await http
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'LCW Marketing Manager',
        mobile: mktMobile,
        email: 'marketing@liftcraftworks.test',
        password: mktPass,
        roleName: UserRole.MARKETING_MANAGER,
        department: 'Marketing',
      })
      .expect(201);

    const webMgrMobile = '9876510103';
    const webMgrPass = 'WebMgrPass!2026';
    await http
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'LCW Website Manager',
        mobile: webMgrMobile,
        email: 'webmgr@liftcraftworks.test',
        password: webMgrPass,
        roleName: UserRole.WEBSITE_MANAGER,
        department: 'Digital',
      })
      .expect(201);

    const editorToken = (
      await http
        .post('/api/v1/auth/crm/login')
        .send({ identifier: editorMobile, password: editorPass })
        .expect(201)
    ).body.data.accessToken as string;

    const mktToken = (
      await http
        .post('/api/v1/auth/crm/login')
        .send({ identifier: mktMobile, password: mktPass })
        .expect(201)
    ).body.data.accessToken as string;

    const webMgrToken = (
      await http
        .post('/api/v1/auth/crm/login')
        .send({ identifier: webMgrMobile, password: webMgrPass })
        .expect(201)
    ).body.data.accessToken as string;

    // 1. Media Library: reject spoofed MIME, upload valid PNG, duplicate guard, public serve
    await http
      .post('/api/v1/media/upload')
      .set('Authorization', `Bearer ${editorToken}`)
      .attach('file', Buffer.from('MZ_NOT_A_PNG_EXECUTABLE'), {
        filename: 'spoof.png',
        contentType: 'image/png',
      })
      .field('folder', MediaFolder.PORTFOLIO)
      .expect(400);

    const uploadRes = await http
      .post('/api/v1/media/upload')
      .set('Authorization', `Bearer ${editorToken}`)
      .attach('file', VALID_PNG_BYTES, {
        filename: 'shaft-install.png',
        contentType: 'image/png',
      })
      .field('folder', MediaFolder.PORTFOLIO)
      .field('title', 'Passenger Shaft Assembly')
      .field('altText', 'Passenger elevator guide rail alignment')
      .field('tags', 'elevator,shaft')
      .expect(201);

    const mediaId = uploadRes.body.data.asset._id as string;
    const mediaPublicUrl = uploadRes.body.data.publicUrl as string;
    expect(uploadRes.body.data.asset.mediaCode).toMatch(/^LCW-MED-/);
    expect(mediaPublicUrl).toBe(`/api/v1/public/media/${mediaId}/file`);

    // Duplicate upload with rejectDuplicate=true returns 409
    await http
      .post('/api/v1/media/upload')
      .set('Authorization', `Bearer ${editorToken}`)
      .attach('file', VALID_PNG_BYTES, {
        filename: 'shaft-install-dup.png',
        contentType: 'image/png',
      })
      .field('folder', MediaFolder.PORTFOLIO)
      .field('rejectDuplicate', 'true')
      .expect(409);

    // Public media file streaming without auth
    await http.get(mediaPublicUrl).expect(200);

    // Metadata rename
    const renameRes = await http
      .patch(`/api/v1/media/${mediaId}`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ title: 'Renamed Shaft Assembly' })
      .expect(200);
    expect(renameRes.body.data.title).toBe('Renamed Shaft Assembly');

    // CONTENT_EDITOR cannot delete media (requires media.delete -> 403)
    await http
      .delete(`/api/v1/media/${mediaId}`)
      .set('Authorization', `Bearer ${editorToken}`)
      .expect(403);

    // CONTENT_EDITOR cannot create portfolio (403); MARKETING_MANAGER can (201)
    await http
      .post('/api/v1/cms/portfolio')
      .set('Authorization', `Bearer ${editorToken}`)
      .send({
        title: 'Blocked Portfolio Draft',
        category: BusinessDivision.LIFTS_ELEVATORS,
        description: 'Should be forbidden for content editor.',
        location: 'Hyderabad',
      })
      .expect(403);

    // 2. Portfolio referencing mediaId blocks deletion; unreferenced delete succeeds
    const portfolioRes = await http
      .post('/api/v1/cms/portfolio')
      .set('Authorization', `Bearer ${mktToken}`)
      .send({
        title: 'Commercial Passenger Lift Installation',
        category: BusinessDivision.LIFTS_ELEVATORS,
        description: 'G+6 passenger lift modernization and controller upgrade.',
        location: 'Madhapur, Hyderabad',
        coverImageId: mediaId,
        coverImageUrl: mediaPublicUrl,
        featured: true,
        status: WebsiteContentStatus.PUBLISHED,
      })
      .expect(201);
    expect(portfolioRes.body.data.projectCode).toMatch(/^LCW-PRF-/);

    // Website Manager has media.delete, but delete must fail with 409 because portfolio references mediaId
    await http
      .delete(`/api/v1/media/${mediaId}`)
      .set('Authorization', `Bearer ${webMgrToken}`)
      .expect(409);

    // Second unreferenced media can be deleted cleanly by Website Manager
    const secondMediaRes = await http
      .post('/api/v1/media/upload')
      .set('Authorization', `Bearer ${editorToken}`)
      .attach('file', SECOND_PNG_BYTES, {
        filename: 'temp-asset.png',
        contentType: 'image/png',
      })
      .field('folder', MediaFolder.GENERAL)
      .expect(201);
    await http
      .delete(`/api/v1/media/${secondMediaRes.body.data.asset._id}`)
      .set('Authorization', `Bearer ${webMgrToken}`)
      .expect(200);

    // Public portfolio shows published project
    const publicPortfolio = await http.get('/api/v1/public/cms/portfolio').expect(200);
    expect(publicPortfolio.body.data).toHaveLength(1);
    expect(publicPortfolio.body.data[0].title).toBe(
      'Commercial Passenger Lift Installation',
    );

    // 3. Website Page CMS: CONTENT_EDITOR cannot write pages (403); WEBSITE_MANAGER creates -> Revisions & Restore -> Publish -> System Page delete guard
    await http
      .post('/api/v1/cms/pages')
      .set('Authorization', `Bearer ${editorToken}`)
      .send({
        slug: 'blocked-page',
        title: 'Blocked Draft',
      })
      .expect(403);

    const pageRes = await http
      .post('/api/v1/cms/pages')
      .set('Authorization', `Bearer ${webMgrToken}`)
      .send({
        slug: 'home-test',
        title: 'LCW Home Draft v1',
        pageType: 'HOME',
        isSystemPage: true,
        sections: [{ key: 'hero', type: 'HERO', heading: 'Initial Heading' }],
      })
      .expect(201);
    const pageId = pageRes.body.data._id as string;

    // Draft page must return 404 publicly
    await http.get('/api/v1/public/cms/pages/home-test').expect(404);

    // Update page creates revision
    await http
      .patch(`/api/v1/cms/pages/${pageId}`)
      .set('Authorization', `Bearer ${webMgrToken}`)
      .send({
        title: 'LCW Home Draft v2',
        sections: [{ key: 'hero', type: 'HERO', heading: 'Updated Heading' }],
        note: 'Second revision',
      })
      .expect(200);

    const revisionsRes = await http
      .get(`/api/v1/cms/pages/${pageId}/revisions`)
      .set('Authorization', `Bearer ${editorToken}`)
      .expect(200);
    expect(revisionsRes.body.data.length).toBeGreaterThanOrEqual(2);
    const v1Revision = revisionsRes.body.data.find(
      (r: { revisionNumber: number }) => r.revisionNumber === 1,
    );
    expect(v1Revision).toBeDefined();

    await http
      .post(`/api/v1/cms/pages/${pageId}/revisions/${v1Revision._id}/restore`)
      .set('Authorization', `Bearer ${webMgrToken}`)
      .expect(201);

    // CONTENT_EDITOR and MARKETING_MANAGER cannot publish Website Pages (403)
    await http
      .post(`/api/v1/cms/pages/${pageId}/publish-status`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ status: WebsiteContentStatus.PUBLISHED })
      .expect(403);
    await http
      .post(`/api/v1/cms/pages/${pageId}/publish-status`)
      .set('Authorization', `Bearer ${mktToken}`)
      .send({ status: WebsiteContentStatus.PUBLISHED })
      .expect(403);

    // WEBSITE_MANAGER publishes Website Page -> accessible publicly without login
    await http
      .post(`/api/v1/cms/pages/${pageId}/publish-status`)
      .set('Authorization', `Bearer ${webMgrToken}`)
      .send({ status: WebsiteContentStatus.PUBLISHED })
      .expect(201);

    const publicPage = await http
      .get('/api/v1/public/cms/pages/home-test')
      .expect(200);
    expect(publicPage.body.data.title).toBe('LCW Home Draft v1');

    // System page cannot be deleted
    await http
      .delete(`/api/v1/cms/pages/${pageId}`)
      .set('Authorization', `Bearer ${webMgrToken}`)
      .expect(400);

    // 4. Testimonials Consent Gate + RBAC + Public Category Filter
    const testRes = await http
      .post('/api/v1/cms/testimonials')
      .set('Authorization', `Bearer ${editorToken}`)
      .send({
        category: TestimonialCategory.LIFTS,
        customerDisplayName: 'Sri Sai Residency Committee',
        serviceCategory: 'Passenger Elevators',
        projectLocation: 'Kukatpally, Hyderabad',
        quote: 'Smooth handover and prompt monthly AMC checklist reporting.',
        consentApproved: false,
      })
      .expect(201);
    const testimonialId = testRes.body.data._id as string;

    // CONTENT_EDITOR cannot approve testimonials
    await http
      .post(`/api/v1/cms/testimonials/${testimonialId}/approve`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ consentApproved: true, publish: true })
      .expect(403);

    // Attempting to publish without customer consent fails (400)
    await http
      .post(`/api/v1/cms/testimonials/${testimonialId}/approve`)
      .set('Authorization', `Bearer ${mktToken}`)
      .send({ consentApproved: false, publish: true })
      .expect(400);

    // With explicit consentApproved=true and publish=true, MARKETING_MANAGER publishes
    await http
      .post(`/api/v1/cms/testimonials/${testimonialId}/approve`)
      .set('Authorization', `Bearer ${mktToken}`)
      .send({ consentApproved: true, publish: true, featured: true })
      .expect(201);

    const publicLiftsTestimonials = await http
      .get('/api/v1/public/cms/testimonials?category=LIFTS')
      .expect(200);
    expect(publicLiftsTestimonials.body.data).toHaveLength(1);
    expect(publicLiftsTestimonials.body.data[0].customerDisplayName).toBe(
      'Sri Sai Residency Committee',
    );

    // 5. Blog CMS Studio: Categories, Authors, Rich HTML Sanitizer, Revisions & Publish Workflow
    const catsRes = await http
      .get('/api/v1/public/cms/blog-categories')
      .expect(200);
    expect(catsRes.body.data.length).toBeGreaterThanOrEqual(9);

    // Only Super Admin can create new categories
    await http
      .post('/api/v1/cms/blog/categories')
      .set('Authorization', `Bearer ${mktToken}`)
      .send({ name: 'Blocked Category' })
      .expect(403);

    await http
      .post('/api/v1/cms/blog/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Lift Safety Standards' })
      .expect(201);

    const authorRes = await http
      .post('/api/v1/cms/blog/authors')
      .set('Authorization', `Bearer ${editorToken}`)
      .send({
        name: 'Arjun Reddy',
        roleTitle: 'Lead Elevator Engineer',
        bio: '12 years commissioning passenger & home elevators.',
      })
      .expect(201);
    const authorId = authorRes.body.data._id as string;

    const blogRes = await http
      .post('/api/v1/cms/blog')
      .set('Authorization', `Bearer ${editorToken}`)
      .send({
        title: 'How to Choose an MRL Passenger Elevator for Apartments',
        category: BlogCategory.ELEVATOR_KNOWLEDGE,
        excerpt: 'Key technical checks before finalizing an MRL lift shaft and motor.',
        contentHtml:
          '<h2>Shaft &amp; Headroom Planning</h2><p>Always verify pit depth, headroom clearance, and ARD readiness.</p><ul><li>Confirm 3-phase power load</li><li>Check emergency rescue device</li></ul><script>alert(1)</script>',
        coverMediaId: mediaId,
        coverImageUrl: mediaPublicUrl,
        coverAlt: 'Passenger elevator shaft installation',
        coverCaption: 'MRL traction setup at Madhapur commercial tower',
        coverCredit: 'LCW Engineering',
        coverFocalPoint: { x: 45, y: 55 },
        coverCropAspect: '16:9',
        authorId,
        tags: ['elevator', 'mrl', 'planning'],
        relatedServiceSlugs: ['passenger-elevators', 'elevator-amc-services'],
        focusKeyword: 'MRL Passenger Elevator',
      })
      .expect(201);
    const blogId = blogRes.body.data._id as string;
    const blogSlug = blogRes.body.data.slug as string;
    expect(blogRes.body.data.contentHtml).not.toContain('<script');
    expect(blogRes.body.data.tocItems.length).toBe(1);

    // Duplicate slug check detects collision
    const slugCheckRes = await http
      .get(`/api/v1/cms/blog/check-slug?slug=${blogSlug}`)
      .set('Authorization', `Bearer ${editorToken}`)
      .expect(200);
    expect(slugCheckRes.body.data.available).toBe(false);

    // Draft hidden publicly
    await http.get(`/api/v1/public/cms/blog/${blogSlug}`).expect(404);

    // CONTENT_EDITOR cannot bypass publish lock via PATCH or POST publish-status (403)
    await http
      .patch(`/api/v1/cms/blog/${blogId}`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ status: WebsiteContentStatus.PUBLISHED })
      .expect(403);
    await http
      .post(`/api/v1/cms/blog/${blogId}/publish-status`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ status: WebsiteContentStatus.PUBLISHED })
      .expect(403);

    // Review -> Approve -> Publish workflow by MARKETING_MANAGER
    await http
      .patch(`/api/v1/cms/blog/${blogId}`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ status: WebsiteContentStatus.REVIEW, note: 'Ready for review' })
      .expect(200);
    await http
      .post(`/api/v1/cms/blog/${blogId}/publish-status`)
      .set('Authorization', `Bearer ${mktToken}`)
      .send({ status: WebsiteContentStatus.APPROVED })
      .expect(201);
    await http
      .post(`/api/v1/cms/blog/${blogId}/publish-status`)
      .set('Authorization', `Bearer ${mktToken}`)
      .send({ status: WebsiteContentStatus.PUBLISHED })
      .expect(201);

    const publicBlogDetail = await http
      .get(`/api/v1/public/cms/blog/${blogSlug}`)
      .expect(200);
    expect(publicBlogDetail.body.data.post.title).toContain('MRL Passenger Elevator');
    expect(publicBlogDetail.body.data.post.authorName).toBe('Arjun Reddy');
    expect(publicBlogDetail.body.data.post.tocItems).toHaveLength(1);

    // View counter increments cleanly on published article
    await http.post(`/api/v1/public/cms/blog/${blogSlug}/view`).expect(201);

    // Restore revision #1 and verify revision history works
    const blogRevs = await http
      .get(`/api/v1/cms/blog/${blogId}/revisions`)
      .set('Authorization', `Bearer ${editorToken}`)
      .expect(200);
    expect(blogRevs.body.data.length).toBeGreaterThanOrEqual(3);
    await http
      .post(`/api/v1/cms/blog/${blogId}/revisions/${blogRevs.body.data[blogRevs.body.data.length - 1]._id}/restore`)
      .set('Authorization', `Bearer ${editorToken}`)
      .expect(201);

    // Unpublish hides article publicly again (404)
    await http
      .post(`/api/v1/cms/blog/${blogId}/publish-status`)
      .set('Authorization', `Bearer ${mktToken}`)
      .send({ status: WebsiteContentStatus.UNPUBLISHED })
      .expect(201);
    await http.get(`/api/v1/public/cms/blog/${blogSlug}`).expect(404);

    // SEO Manager: CONTENT_EDITOR blocked (403), MARKETING_MANAGER succeeds (201)
    await http
      .post('/api/v1/cms/seo')
      .set('Authorization', `Bearer ${editorToken}`)
      .send({
        routePath: '/blog',
        seoTitle: 'Engineering Blog | LIFTCRAFT WORKS',
        metaDescription: 'Technical engineering articles.',
      })
      .expect(403);

    await http
      .post('/api/v1/cms/seo')
      .set('Authorization', `Bearer ${mktToken}`)
      .send({
        routePath: '/blog',
        seoTitle: 'Engineering Blog | LIFTCRAFT WORKS',
        metaDescription: 'Technical engineering articles from LCW.',
        noIndex: false,
        includeInSitemap: true,
      })
      .expect(201);

    const publicSeo = await http.get('/api/v1/public/cms/seo').expect(200);
    expect(
      publicSeo.body.data.some((s: { routePath: string }) => s.routePath === '/blog'),
    ).toBe(true);

    // 6. Public Enquiry sourcePage + duplicate mobile detection
    const firstEnq = await http
      .post('/api/v1/public/enquiries')
      .send({
        customerName: 'Ramesh Verma',
        mobile: '9876543210',
        serviceCategory: ServiceCategory.PASSENGER_ELEVATOR,
        location: 'Banjara Hills, Hyderabad',
        projectDescription: 'Need a 6-passenger elevator quote for G+4 building.',
        sourcePage: '/services/passenger-elevators',
      })
      .expect(201);

    const secondEnq = await http
      .post('/api/v1/public/enquiries')
      .send({
        customerName: 'Ramesh Verma',
        mobile: '9876543210',
        serviceCategory: ServiceCategory.ELEVATOR_MAINTENANCE,
        location: 'Banjara Hills, Hyderabad',
        projectDescription: 'Follow-up quote inquiry for AMC coverage as well.',
        sourcePage: '/services/elevator-amc-services',
      })
      .expect(201);

    const enqListRes = await http
      .get('/api/v1/enquiries')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const items = (enqListRes.body.data.items || enqListRes.body.data) as Array<{
      _id: string;
      sourcePage?: string;
      duplicateOfEnquiryId?: string;
    }>;
    const secondStored = items.find((e) => e._id === secondEnq.body.data.id);
    expect(secondStored?.sourcePage).toBe('/services/elevator-amc-services');
    expect(secondStored?.duplicateOfEnquiryId).toBe(firstEnq.body.data.id);
  });
});
