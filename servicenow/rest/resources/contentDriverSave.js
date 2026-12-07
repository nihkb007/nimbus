// Nimbus REST resource: POST /v1/content/drivers (Content save driver pack). Nimbus Sequence Builder or Admin, checked in IntuneImagingContent.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('contentDriverSave', request, response);
})(request, response);
