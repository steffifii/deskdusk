package sg.deskdusk.auth;

import java.util.UUID;

/** Who is making the request, read from the database for every request. */
public record CurrentUser(UUID id, boolean isPlatformAdmin) {}
