// Nimbus REST resource: POST /v1/enroll/claim (Enrollment repair claim). Device, no ServiceNow sign-in: the one-time code is checked in IntuneImagingEnroll.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('enrollClaim', request, response);
})(request, response);
