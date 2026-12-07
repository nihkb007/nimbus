// Nimbus REST resource: POST /v1/content/steps (Content save step). Nimbus Sequence Builder or Admin, checked in IntuneImagingContent.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('contentStepSave', request, response);
})(request, response);
