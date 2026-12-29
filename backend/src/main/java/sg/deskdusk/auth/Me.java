package sg.deskdusk.auth;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

/** The logged-in person and every place they can work. Same shape as Me in the frontend's types/api.ts. */
public record Me(User user, List<Place> contexts, String activeContextKey) {

  /** Everything about the user except the password hash. */
  public record User(
      UUID id, String fullName, String email, String phone, boolean isPlatformAdmin,
      OffsetDateTime createdAt, OffsetDateTime updatedAt, UUID lastActiveMembershipId) {}

  /** One membership, or the platform admin's console (key "platform_admin", no organisation). */
  public record Place(
      String key, UUID membershipId, String roleCode, String roleName, UUID orgId, String orgName,
      String orgType, String dashboardRoute) {}
}
