package com.aabit.backend.tasks.config;

import com.aabit.backend.auth.util.SecurityUtils;
import com.aabit.backend.exception.AppException;
import com.aabit.backend.tasks.dto.TaskDtos.GateStatusResponse;
import com.aabit.backend.tasks.service.TaskGateService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.UUID;

@Component
@RequiredArgsConstructor
public class TaskGateInterceptor implements HandlerInterceptor {

    private final TaskGateService gateService;
    private final SecurityUtils securityUtils;

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return true;
        }
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || "anonymousUser".equals(auth.getPrincipal())) {
            return true;
        }
        UUID userId = securityUtils.getCurrentUserId();
        GateStatusResponse gate = gateService.evaluateGate(userId);
        if (gate.locked()) {
            throw new AppException(HttpStatus.LOCKED, gate.message());
        }
        return true;
    }
}
