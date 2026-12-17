package com.aabit.backend.tasks.config;

import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
@RequiredArgsConstructor
public class TaskGateWebConfig implements WebMvcConfigurer {

    private final TaskGateInterceptor taskGateInterceptor;

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(taskGateInterceptor)
                .addPathPatterns(
                        "/api/v1/tracker/**",
                        "/api/v1/roadmaps/**",
                        "/api/v1/experiences/**",
                        "/api/v1/tags/**"
                );
    }
}
