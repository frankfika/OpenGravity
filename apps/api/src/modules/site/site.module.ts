import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { StudioWorksController } from './studio-works.controller';
import { SiteController } from './site.controller';
import { SiteService } from './site.service';
import { TopicsController } from './topics.controller';
import { TopicsService } from './topics.service';
import { TopicScionClient } from './topic-scion.client';

import { TopicWorksService } from './topic-works.service';
import { TopicWorksController } from './topic-works.controller';

@Module({
  imports: [AuthModule],
  controllers: [SiteController, TopicsController, TopicWorksController, StudioWorksController],
  providers: [SiteService, TopicsService, TopicScionClient, TopicWorksService],
  exports: [SiteService, TopicWorksService],
})
export class SiteModule {}
