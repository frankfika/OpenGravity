import { Module } from '@nestjs/common';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { RagService } from './rag.service';
import { ChatCapabilityService } from './chat-capability.service';
import { TopicPreviewController } from './topic-preview.controller';
import { TopicPreviewService } from './topic-preview.service';
import { SiteModule } from '../site/site.module';
import { AiModelGatewayModule } from '../ai-model-gateway/ai-model-gateway.module';
import { CourseAccessPolicyModule } from '../../common/course-access/course-access-policy.module';
// AiConfigModule 是 @Global, AiConfigService 在此模块内可直接注入,无需 import。

@Module({
  imports: [CourseAccessPolicyModule, SiteModule, AiModelGatewayModule],
  controllers: [ChatController, TopicPreviewController],
  providers: [ChatService, RagService, ChatCapabilityService, TopicPreviewService],
})
export class ChatModule {}
