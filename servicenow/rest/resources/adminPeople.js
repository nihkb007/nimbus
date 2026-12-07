// Nimbus REST resource: GET /v1/admin/people (people and groups to grant to). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminPeople', request, response);
})(request, response);
