import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BlogAuthor, BlogAuthorSchema } from './schemas/blog-author.schema';
import {
  BlogCategoryConfig,
  BlogCategoryConfigSchema,
} from './schemas/blog-category.schema';
import { BlogPost, BlogPostSchema } from './schemas/blog-post.schema';
import {
  ContentRevision,
  ContentRevisionSchema,
} from './schemas/content-revision.schema';
import {
  PortfolioProject,
  PortfolioProjectSchema,
} from './schemas/portfolio-project.schema';
import { SeoSetting, SeoSettingSchema } from './schemas/seo-setting.schema';
import { Testimonial, TestimonialSchema } from './schemas/testimonial.schema';
import { WebsitePage, WebsitePageSchema } from './schemas/website-page.schema';
import { WebsiteCmsController } from './website-cms.controller';
import { WebsiteCmsService } from './website-cms.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WebsitePage.name, schema: WebsitePageSchema },
      { name: PortfolioProject.name, schema: PortfolioProjectSchema },
      { name: Testimonial.name, schema: TestimonialSchema },
      { name: BlogPost.name, schema: BlogPostSchema },
      { name: BlogCategoryConfig.name, schema: BlogCategoryConfigSchema },
      { name: BlogAuthor.name, schema: BlogAuthorSchema },
      { name: SeoSetting.name, schema: SeoSettingSchema },
      { name: ContentRevision.name, schema: ContentRevisionSchema },
    ]),
  ],
  controllers: [WebsiteCmsController],
  providers: [WebsiteCmsService],
  exports: [WebsiteCmsService, MongooseModule],
})
export class WebsiteCmsModule {}
