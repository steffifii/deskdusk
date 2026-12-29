package sg.deskdusk.admin;

import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import sg.deskdusk.auth.CurrentUser;

/** Platform admin only (checked in SecurityConfig). Password links are in AuthController. */
@RestController
class PeopleController {

  private final People people;

  PeopleController(People people) {
    this.people = people;
  }

  @GetMapping("/api/admin/organisations")
  List<People.Organisation> organisations() {
    return people.organisations();
  }

  @PostMapping("/api/admin/organisations")
  @ResponseStatus(HttpStatus.CREATED)
  People.Organisation addOrganisation(@AuthenticationPrincipal CurrentUser admin, @RequestBody People.OrganisationForm body) {
    return people.addOrganisation(admin.id(), body);
  }

  @PatchMapping("/api/admin/organisations/{id}")
  People.Organisation changeOrganisation(@AuthenticationPrincipal CurrentUser admin, @PathVariable UUID id, @RequestBody People.OrganisationForm body) {
    return people.changeOrganisation(admin.id(), id, body);
  }

  @GetMapping("/api/admin/people")
  List<People.Person> people() {
    return people.people();
  }

  @GetMapping("/api/admin/students-without-login")
  List<People.StudentWithoutLogin> studentsWithoutLogin() {
    return people.studentsWithoutLogin();
  }

  @PostMapping("/api/admin/people")
  @ResponseStatus(HttpStatus.CREATED)
  People.Person add(@AuthenticationPrincipal CurrentUser admin, @RequestBody People.NewPerson body) {
    return people.add(admin.id(), body);
  }

  @PatchMapping("/api/admin/people/{id}")
  People.Person change(@AuthenticationPrincipal CurrentUser admin, @PathVariable UUID id, @RequestBody People.PersonForm body) {
    return people.change(admin.id(), id, body);
  }

  @PatchMapping("/api/admin/memberships/{id}")
  People.Person changeMembership(@AuthenticationPrincipal CurrentUser admin, @PathVariable UUID id, @RequestBody People.MembershipForm body) {
    return people.changeMembership(admin.id(), id, body);
  }
}
