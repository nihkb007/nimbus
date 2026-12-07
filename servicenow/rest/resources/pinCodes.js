// Nimbus REST resource: GET /v1/admin/techcodes (Admin tech codes). Nimbus Admins only (IntuneImagingMenu checks the role). Never returns a code.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('pinCodes', request, response);
})(request, response);
