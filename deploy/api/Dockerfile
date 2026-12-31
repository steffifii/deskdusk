# The DeskDusk server as an image. Built on the server itself, so it always fits its processor (ARM or not).
# app.jar is made on the laptop and copied here first: docs/DEPLOY.md, part 2. Settings come from ../.env.
FROM eclipse-temurin:21-jre
WORKDIR /app
RUN useradd --system deskdusk
COPY app.jar .
USER deskdusk
EXPOSE 8080
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=60", "-jar", "app.jar"]
