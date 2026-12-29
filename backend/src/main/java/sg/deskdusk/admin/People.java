package sg.deskdusk.admin;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import sg.deskdusk.common.ApiException;
import sg.deskdusk.common.AuditLog;
import sg.deskdusk.tuition.Agreements;

/** Companies, tuition centres and the people in them. There is no public sign-up: the platform admin adds everyone. */
@Service
class People {

  record Organisation(UUID id, String name, String orgType, String uen, String billingEmail, boolean isActive, int peopleCount) {}

  /** When changing one, a missing field stays as it is. The type can't change. */
  record OrganisationForm(String name, String orgType, String uen, String billingEmail, Boolean isActive) {}

  record Membership(
      UUID id, UUID userId, UUID orgId, String orgName, String roleCode, String roleName, boolean isActive, UUID managerMembershipId, String managerName) {}

  /** hasPassword is false until they have used their invitation link. */
  record Person(UUID id, String fullName, String email, String phone, boolean isPlatformAdmin, boolean hasPassword, List<Membership> memberships) {}

  /** managerMembershipId: for employees. studentId: links a student the centre already has; otherwise a new one is made. */
  record NewPerson(String fullName, String email, String phone, UUID orgId, String roleCode, UUID managerMembershipId, UUID studentId) {}

  record PersonForm(String fullName, String email, String phone) {}

  record MembershipForm(Boolean isActive, UUID managerMembershipId) {}

  /** A student at a centre who has no login yet. */
  record StudentWithoutLogin(UUID id, UUID orgId, String fullName) {}

  private record PersonRow(UUID id, String fullName, String email, String phone, boolean isPlatformAdmin, boolean hasPassword) {}

  private record Role(int id, String orgType) {}

  private static final Set<String> TYPES = Set.of("company", "tuition_centre");

  private final JdbcClient jdbc;
  private final Agreements agreements;
  private final AuditLog audit;

  People(JdbcClient jdbc, Agreements agreements, AuditLog audit) {
    this.jdbc = jdbc;
    this.agreements = agreements;
    this.audit = audit;
  }

  List<Organisation> organisations() {
    return organisations("", null);
  }

  /** With its wallet. A tuition centre also gets its first revenue share rule. */
  @Transactional
  Organisation addOrganisation(UUID adminId, OrganisationForm in) {
    String name = required(in.name(), "Enter a name.");
    if (in.orgType() == null || !TYPES.contains(in.orgType())) throw ApiException.invalid("Choose company or tuition centre.");
    refuseSameName(name, new UUID(0, 0));
    UUID id = jdbc.sql("INSERT INTO organisations (name, org_type, uen, billing_email) VALUES (:name, CAST(:type AS org_type), :uen, :email) RETURNING id")
        .param("name", name).param("type", in.orgType()).param("uen", optional(in.uen())).param("email", email(in.billingEmail(), false)).query(UUID.class).single();
    jdbc.sql("INSERT INTO wallets (org_id) VALUES (:id)").param("id", id).update();
    Organisation added = organisation(id);
    audit.record(adminId, "organisation.created", "organisation", id, null, added);
    if (in.orgType().equals("tuition_centre")) agreements.addStartingRule(adminId, id);
    return added;
  }

  /** Switched off: nobody can open it any more. Its history stays. */
  @Transactional
  Organisation changeOrganisation(UUID adminId, UUID id, OrganisationForm in) {
    jdbc.sql("SELECT id FROM organisations WHERE id = :id FOR NO KEY UPDATE").param("id", id).query(UUID.class).optional()
        .orElseThrow(() -> ApiException.notFound("Organisation not found."));
    Organisation old = organisation(id);
    if (in.orgType() != null && !in.orgType().equals(old.orgType)) throw ApiException.invalid("The type can't be changed.");
    String name = in.name() == null ? old.name : required(in.name(), "Enter a name.");
    refuseSameName(name, id);
    jdbc.sql("UPDATE organisations SET name = :name, uen = :uen, billing_email = :email, is_active = :active WHERE id = :id")
        .param("name", name).param("uen", in.uen() == null ? old.uen : optional(in.uen()))
        .param("email", in.billingEmail() == null ? old.billingEmail : email(in.billingEmail(), false))
        .param("active", in.isActive() == null ? old.isActive : in.isActive()).param("id", id).update();
    Organisation next = organisation(id);
    audit.record(adminId, "organisation.updated", "organisation", id, old, next);
    return next;
  }

  List<Person> people() {
    return people("", null);
  }

  List<StudentWithoutLogin> studentsWithoutLogin() {
    return jdbc.sql("SELECT id, org_id, full_name FROM students WHERE user_id IS NULL AND is_active ORDER BY lower(full_name)").query(StudentWithoutLogin.class).list();
  }

  /** Someone who already has a login only gets the extra role, so one login covers several places. */
  @Transactional
  Person add(UUID adminId, NewPerson in) {
    String email = email(in.email(), true);
    UUID user = jdbc.sql("SELECT id FROM users WHERE lower(email) = lower(:email)").param("email", email).query(UUID.class).optional().orElse(null);
    if (user == null) {
      String name = required(in.fullName(), "Enter a name.");
      try {
        user = jdbc.sql("INSERT INTO users (full_name, email, phone) VALUES (:name, :email, :phone) RETURNING id")
            .param("name", name).param("email", email).param("phone", optional(in.phone())).query(UUID.class).single();
      } catch (DuplicateKeyException e) {
        throw emailTaken();
      }
      jdbc.sql("INSERT INTO wallets (user_id) VALUES (:id)").param("id", user).update();
      audit.record(adminId, "user.created", "user", user, Map.of());
    }
    join(adminId, user, in);
    return person(user);
  }

  private void join(UUID adminId, UUID user, NewPerson in) {
    if (in.orgId() == null) throw ApiException.invalid("Pick a company or centre.");
    String orgType = jdbc.sql("SELECT org_type::text FROM organisations WHERE id = :id AND is_active").param("id", in.orgId()).query(String.class).optional()
        .orElseThrow(() -> ApiException.notFound("Organisation not found."));
    Role role = jdbc.sql("SELECT id, org_type::text AS org_type FROM roles WHERE code = :code").param("code", in.roleCode()).query(Role.class).optional()
        .orElseThrow(() -> ApiException.invalid("Pick a role."));
    if (!orgType.equals(role.orgType)) {
      throw ApiException.invalid(orgType.equals("company") ? "A company has employees and managers." : "A tuition centre has teachers, students and centre admins.");
    }
    checkManager(in.managerMembershipId(), in.orgId(), in.roleCode(), null);
    boolean already = jdbc.sql("SELECT EXISTS (SELECT 1 FROM org_memberships WHERE org_id = :org AND user_id = :user AND role_id = :role)")
        .param("org", in.orgId()).param("user", user).param("role", role.id).query(Boolean.class).single();
    if (already) throw ApiException.conflict("already_member", "This person already has that role there.");
    UUID id = jdbc.sql("INSERT INTO org_memberships (org_id, user_id, role_id, reports_to_membership_id) VALUES (:org, :user, :role, :manager) RETURNING id")
        .param("org", in.orgId()).param("user", user).param("role", role.id).param("manager", in.managerMembershipId()).query(UUID.class).single();
    if (in.roleCode().equals("student")) linkStudent(user, in);
    audit.record(adminId, "membership.created", "org_membership", id, Map.of("userId", user, "orgId", in.orgId(), "role", in.roleCode()));
  }

  private void linkStudent(UUID user, NewPerson in) {
    if (in.studentId() == null) {
      jdbc.sql("INSERT INTO students (org_id, full_name, user_id) SELECT :org, full_name, id FROM users WHERE id = :user").param("org", in.orgId()).param("user", user).update();
      return;
    }
    int linked = jdbc.sql("UPDATE students SET user_id = :user WHERE id = :id AND org_id = :org AND user_id IS NULL AND is_active")
        .param("user", user).param("id", in.studentId()).param("org", in.orgId()).update();
    if (linked == 0) throw ApiException.invalid("That student isn't at this centre, or already has a login.");
  }

  /** A new email also cancels any password link sent to the old one. */
  @Transactional
  Person change(UUID adminId, UUID id, PersonForm in) {
    jdbc.sql("SELECT id FROM users WHERE id = :id FOR UPDATE").param("id", id).query(UUID.class).optional().orElseThrow(() -> ApiException.notFound("User not found."));
    Person old = person(id);
    String email = in.email() == null ? old.email : email(in.email(), true);
    boolean taken = jdbc.sql("SELECT EXISTS (SELECT 1 FROM users WHERE lower(email) = lower(:email) AND id <> :id)").param("email", email).param("id", id).query(Boolean.class).single();
    if (taken) throw emailTaken();
    jdbc.sql("UPDATE users SET full_name = :name, email = :email, phone = :phone, updated_at = now() WHERE id = :id")
        .param("name", in.fullName() == null ? old.fullName : required(in.fullName(), "Enter a name.")).param("email", email)
        .param("phone", in.phone() == null ? old.phone : optional(in.phone())).param("id", id).update();
    audit.record(adminId, "user.updated", "user", id, Map.of("emailChanged", !email.equals(old.email)));
    return person(id);
  }

  /** Removing someone switches their role off. Their bookings, payments and classes stay. */
  @Transactional
  Person changeMembership(UUID adminId, UUID id, MembershipForm in) {
    UUID user = jdbc.sql("SELECT user_id FROM org_memberships WHERE id = :id FOR UPDATE").param("id", id).query(UUID.class).optional()
        .orElseThrow(() -> ApiException.notFound("Membership not found."));
    Membership old = person(user).memberships.stream().filter(m -> m.id.equals(id)).findFirst().orElseThrow();
    checkManager(in.managerMembershipId(), old.orgId, old.roleCode, id);
    boolean active = in.isActive() == null ? old.isActive : in.isActive();
    UUID manager = in.managerMembershipId() == null ? old.managerMembershipId : in.managerMembershipId();
    jdbc.sql("UPDATE org_memberships SET is_active = :active, reports_to_membership_id = :manager WHERE id = :id")
        .param("active", active).param("manager", manager).param("id", id).update();
    if (old.roleCode.equals("student") && active != old.isActive) {
      jdbc.sql("UPDATE students SET is_active = :active WHERE org_id = :org AND user_id = :user").param("active", active).param("org", old.orgId).param("user", user).update();
      if (!active) {
        jdbc.sql("UPDATE class_enrolments SET status = 'withdrawn' WHERE student_id IN (SELECT id FROM students WHERE org_id = :org AND user_id = :user)")
            .param("org", old.orgId).param("user", user).update();
      }
    }
    Person next = person(user);
    audit.record(adminId, "membership.updated", "org_membership", id, old, next.memberships.stream().filter(m -> m.id.equals(id)).findFirst().orElseThrow());
    return next;
  }

  private void checkManager(UUID manager, UUID orgId, String roleCode, UUID self) {
    if (manager == null) return;
    if (!"employee".equals(roleCode)) throw ApiException.invalid("Only employees report to a manager.");
    boolean manages = !manager.equals(self) && jdbc.sql("""
            SELECT EXISTS (SELECT 1 FROM org_memberships m JOIN roles r ON r.id = m.role_id
                            WHERE m.id = :id AND m.org_id = :org AND r.code = 'manager' AND m.is_active)""")
        .param("id", manager).param("org", orgId).query(Boolean.class).single();
    if (!manages) throw ApiException.invalid("Pick a manager in the same company.");
  }

  private void refuseSameName(String name, UUID exceptId) {
    boolean taken = jdbc.sql("SELECT EXISTS (SELECT 1 FROM organisations WHERE lower(name) = lower(:name) AND id <> :id)").param("name", name).param("id", exceptId).query(Boolean.class).single();
    if (taken) throw ApiException.conflict("bad_request", "There is already a company or centre with that name.");
  }

  private Organisation organisation(UUID id) {
    return organisations("WHERE o.id = :id", id).getFirst();
  }

  private List<Organisation> organisations(String filter, UUID id) {
    return jdbc.sql("""
            SELECT o.id, o.name, o.org_type::text AS org_type, o.uen, o.billing_email, o.is_active,
                   (SELECT count(DISTINCT user_id) FROM org_memberships m WHERE m.org_id = o.id AND m.is_active) AS people_count
              FROM organisations o
            """ + filter + " ORDER BY lower(o.name)").param("id", id, java.sql.Types.OTHER).query(Organisation.class).list();
  }

  private Person person(UUID id) {
    return people("WHERE u.id = :id", id).getFirst();
  }

  private List<Person> people(String filter, UUID id) {
    Map<UUID, List<Membership>> memberships = new HashMap<>();
    jdbc.sql("""
            SELECT m.id, m.user_id, o.id AS org_id, o.name AS org_name, r.code AS role_code, r.name AS role_name, m.is_active,
                   m.reports_to_membership_id AS manager_membership_id, boss.full_name AS manager_name
              FROM org_memberships m JOIN organisations o ON o.id = m.org_id JOIN roles r ON r.id = m.role_id JOIN users u ON u.id = m.user_id
              LEFT JOIN org_memberships b ON b.id = m.reports_to_membership_id LEFT JOIN users boss ON boss.id = b.user_id
            """ + filter + " ORDER BY lower(o.name), r.id").param("id", id, java.sql.Types.OTHER).query(Membership.class).list()
        .forEach(m -> memberships.computeIfAbsent(m.userId, k -> new java.util.ArrayList<>()).add(m));
    return jdbc.sql("SELECT u.id, u.full_name, u.email, u.phone, u.is_platform_admin, u.password_hash IS NOT NULL AS has_password FROM users u " + filter + " ORDER BY lower(u.full_name), u.id")
        .param("id", id, java.sql.Types.OTHER).query(PersonRow.class).list().stream()
        .map(u -> new Person(u.id, u.fullName, u.email, u.phone, u.isPlatformAdmin, u.hasPassword, memberships.getOrDefault(u.id, List.of()))).toList();
  }

  private static ApiException emailTaken() {
    return new ApiException(HttpStatus.CONFLICT, "email_taken", "Someone already uses that email.");
  }

  private static String email(String text, boolean needed) {
    String email = needed ? required(text, "Enter an email address.") : optional(text);
    if (email != null && !email.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+")) throw ApiException.invalid("Enter a valid email address.");
    return email;
  }

  private static String required(String text, String message) {
    if (text == null || text.isBlank()) throw ApiException.invalid(message);
    return text.strip();
  }

  private static String optional(String text) {
    return text == null || text.isBlank() ? null : text.strip();
  }
}
